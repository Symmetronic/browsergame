# Browsergame

[![Continuous Integration](https://github.com/Symmetronic/browsergame/actions/workflows/continuous-integration.yml/badge.svg?branch=main)](https://github.com/Symmetronic/browsergame/actions/workflows/continuous-integration.yml) [![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-%23FE5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)

A game that runs in the browser. [Play it on GitHub Pages](https://symmetronic.github.io/browsergame/).

Every push to `main` that passes CI deploys the build to GitHub Pages.

## The game

**Neon Rally** is a small neon paddle duel that shows what peer-to-peer play in the browser can do. Play against a bot (easy, medium or hard), or host a game and send the invite link to a friend. First to 7 points wins.

- **Peer-to-peer.** [PeerJS](https://peerjs.com/) connects the two browsers over WebRTC. Its free public cloud server only brokers the connection; game data then flows directly between the players.
- **Netcode.** Each player owns their own paddle, so it responds instantly. The host simulates the ball and the score and sends snapshots 30 times a second. The guest predicts the ball between snapshots and smoothly corrects it.
- **Every player at the bottom.** The guest sees the field rotated, so both players defend the bottom edge. That fits phones in portrait.
- **Controls.** Drag on a touch screen, move the mouse, or use ← → or A / D.

| Module                   | Responsibility                                              |
| ------------------------ | ----------------------------------------------------------- |
| `src/game/simulation.ts` | Deterministic game rules: ball, paddles, scoring            |
| `src/game/bot.ts`        | Bot opponent with three difficulties                        |
| `src/game/session.ts`    | Bot, host and guest sessions behind one interface           |
| `src/net/peer-link.ts`   | Adapter around PeerJS: open a room, join a room, send data  |
| `src/net/protocol.ts`    | Messages between host and guest, validated when they arrive |
| `src/view/`              | Canvas rendering, input and synthesized sound               |

Development pursues three equal goals:

- **Security.** Agents work autonomously, so the environment, not the agent, limits what can go wrong.
- **Verifiable quality.** Every change, human or AI-generated, is checked by machines. Fast automated review enables fast development.
- **Shift-left.** Errors surface as early as possible: in the editor, on commit, before the agent stops, in CI. At build time rather than at runtime.

[CODING_STANDARDS.md](CODING_STANDARDS.md) covers the principles and rules that follow from these goals.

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
