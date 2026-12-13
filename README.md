# Fuse Blobs

[![Continuous Integration](https://github.com/Symmetronic/browsergame/actions/workflows/continuous-integration.yml/badge.svg?branch=main)](https://github.com/Symmetronic/browsergame/actions/workflows/continuous-integration.yml) [![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-%23FE5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)

A cozy bomb maze party game for 1 to 8 players that runs in the browser. [Play it on GitHub Pages](https://symmetronic.github.io/browsergame/).

Every push to `main` that passes CI deploys the build to GitHub Pages.

Development pursues three equal goals:

- **Security.** Agents work autonomously, so the environment, not the agent, limits what can go wrong.
- **Verifiable quality.** Every change, human or AI-generated, is checked by machines. Fast automated review enables fast development.
- **Shift-left.** Errors surface as early as possible: in the editor, on commit, before the agent stops, in CI. At build time rather than at runtime.

[CODING_STANDARDS.md](CODING_STANDARDS.md) covers the principles and rules that follow from these goals.

## The game

Blobs drop bombs in a maze, break crates and collect power-ups (+bomb, +range, +speed). The last blob wobbling wins the round, and the first to win 3 rounds wins the match. After 2 minutes, walls close the arena from the outside in.

- **Play with bots** starts a local match against 3 bots. The lobby can add up to 7 and set each to Easy, Normal or Hard.
- **Host online game** opens a room with a 4-letter code on the public PeerJS server. Friends join with the code or the invite link (`?room=CODE`). Bots fill seats, and a bot takes over when a guest drops.
- Three arenas: Classic, Ice Rink (blobs slide) and Portals (blobs warp between paired portals).
- Phones play in landscape with a joystick on the left half and a bomb button on the right. Desktops use WASD or the arrow keys, Space to drop a bomb, 1 to 6 for emotes and M to mute.

### Netcode

The host runs the only authoritative simulation at 30 ticks per second, and guests connect to the host in a star. Every second tick, the host sends each guest a binary snapshot. It contains positions quantized to 1/1000 tile and only the tiles that changed since the snapshot the guest last acknowledged. Guests send their input in small batches that repeat unacknowledged samples, so the data channel can run unordered without waiting for retransmits. Guests predict their own blob, reconcile it with each snapshot and smooth out corrections. They show other blobs 3 ticks in the past, interpolated between snapshots. With 8 players, a guest receives about 2 KB/s and sends about 0.25 KB/s.

### Modules

| Module                  | Responsibility                                                        |
| ----------------------- | --------------------------------------------------------------------- |
| `src/game/arena.ts`     | Arena layouts: tiles, spawns, ice, portals and the closing spiral     |
| `src/game/round.ts`     | Deterministic simulation of one round: movement, bombs, blasts        |
| `src/game/match.ts`     | Rounds, countdowns, scores and the winner of a match                  |
| `src/game/bot.ts`       | Bot players in three difficulties                                     |
| `src/game/random.ts`    | Seeded random numbers, so that every simulation is reproducible       |
| `src/session/lobby.ts`  | Participants, colors, bots and the arena choice before a match        |
| `src/session/host.ts`   | Local or hosted session: runs the match and serves guests             |
| `src/session/guest.ts`  | Guest session: prediction, reconciliation and interpolation           |
| `src/net/protocol.ts`   | Binary encoding of snapshots, inputs and control messages             |
| `src/net/connection.ts` | Ordered control messages over an unordered channel                    |
| `src/net/peer.ts`       | Adapter for PeerJS                                                    |
| `src/view/app.ts`       | Screens, the frame loop and the session lifecycle                     |
| `src/view/renderer.ts`  | Canvas drawing of arenas and blobs                                    |
| `src/view/effects.ts`   | Particles, screen shake and flashes                                   |
| `src/view/moments.ts`   | What happened between two frames, which drives effects, sound and HUD |
| `src/view/sound.ts`     | Synthesized sound effects and vibration                               |
| `src/view/controls.ts`  | Touch joystick, bomb button and keyboard                              |
| `src/view/hud.ts`       | Player chips, timer, banners and emotes                               |
| `src/view/screens.ts`   | Menu, lobby, connecting and match-over screens                        |

## Quick start

1. Install Docker, VS Code and the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension.
2. Open the repository in VS Code and run **Dev Containers: Reopen in Container**.
3. Log in to Claude Code on first start. The login and `node_modules` live in Docker volumes and survive rebuilds.

Run everything inside the Dev Container. Outside it, `npm` fails on purpose.

| Command               | Purpose                                                |
| --------------------- | ------------------------------------------------------ |
| `npm run dev`         | Serve the game on port 8080 with live reload           |
| `npm run verify`      | Format, type, lint and license checks, tests and build |
| `npm run fix`         | Auto-fix lint and format issues                        |
| `npm test`            | Tests only                                             |
| `npm run audit:check` | Known vulnerabilities in dependencies                  |

## How the environment is protected

Claude Code runs with `bypassPermissions`, so it works without prompts. This is acceptable only because the Dev Container confines it:

| Protection                                                                              | Reason                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Firewall allows outbound traffic only to GitHub, Anthropic, npm and VS Code             | Agents cannot send data or download code from anywhere else |
| No general `sudo`, only for the firewall script                                         | Agents cannot disable the firewall                          |
| `.env` files blocked for Read and Bash                                                  | Secrets stay out of the model context                       |
| Browser (Chrome DevTools MCP) limited to `localhost`                                    | The browser stays inside the container                      |
| Telemetry off for Claude Code, VS Code, Chrome DevTools and `DO_NOT_TRACK` tools        | No usage data leaves the container                          |
| `.npmrc`: exact versions, 7-day release age, no install scripts, no git or tarball deps | Reduces supply-chain attacks                                |
| `npm` works only with the registry set by the container                                 | Dependencies are installed only inside the sandbox          |
| CI runs in the same container image with read-only token and no persisted credentials   | Same checks everywhere, minimal privileges                  |

Each protection is covered by a test in `tests/specs/repository/`, so a misconfiguration or a breaking tool update fails CI.
