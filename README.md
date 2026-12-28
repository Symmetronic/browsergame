# Couch Arcade

[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-%23FE5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)

A lobby for peer-to-peer party games in the browser, for 1 to 8 players. [Play it on GitHub Pages](https://symmetronic.github.io/browsergame/).

Every push to `main` that passes CI deploys the build to GitHub Pages.

Development pursues three equal goals:

- **Security.** Agents work autonomously, so the environment, not the agent, limits what can go wrong.
- **Verifiable quality.** Every change, human or AI-generated, is checked by machines. Fast automated review enables fast development.
- **Shift-left.** Errors surface as early as possible: in the editor, on commit, before the agent stops, in CI. At build time rather than at runtime.

[CODING_STANDARDS.md](CODING_STANDARDS.md) covers the principles and rules that follow from these goals.

## How it plays

1. **Play** opens a lobby on your own device. Nothing connects to a server yet.
2. **Invite friends** opens a room with a 4-letter code on the public PeerJS server and copies the invite link (`?room=CODE`). Friends join with the code or the link and wait in the lobby. A friend who joins while a game runs waits for the next one.
3. The host picks a game from the dropdown, and everyone sees the choice. **Start game** starts it for everyone in the lobby.
4. From there the game is in charge: its own setup screen (bots, levels), its own rules, and its own way back to the lobby.

## Games

| Game                                         | Players | In short                                                         |
| -------------------------------------------- | ------- | ---------------------------------------------------------------- |
| [Fuse Blobs](src/games/fuse-blobs/README.md) | 1–8     | Bomb maze: break crates, be the last blob alive                  |
| [Cat Pier](src/games/cat-pier/README.md)     | 1–6     | Co-op fishing: two piers of plush cats race for the bigger catch |

[docs/NEW_GAME.md](docs/NEW_GAME.md) explains how to add a game.

## Architecture

| Path              | Responsibility                                                                 |
| ----------------- | ------------------------------------------------------------------------------ |
| `src/platform/`   | Menu, lobby, invites, PeerJS rooms, and the lobby protocol shared by all games |
| `src/kit/`        | What games may use: the game contract (`game.ts`), DOM and binary helpers      |
| `src/games/<id>/` | One game: its own netcode, rendering, bots, sound and styles                   |
| `src/catalog.ts`  | The list of games, imported only through each game's `manifest.ts`             |
| `src/main.ts`     | Starts the platform with the catalog                                           |

Games are independent of each other and of the platform internals. `eslint-plugin-boundaries` enforces this in `eslint.config.ts`:

- A game imports only its own folder and `src/kit/`.
- The platform imports only itself and `src/kit/`.
- `src/catalog.ts` imports games only through their `manifest.ts`.
- Tests follow the same rules: `tests/specs/games/<id>/` tests one game, `tests/specs/platform/` tests the platform.

So the work to add a game does not grow with the number of games: an agent reads `docs/NEW_GAME.md`, `src/kit/` and its own game folder. The build loads each game only when it starts.

### Netcode

The host runs the authority, and guests connect to the host in a star over one PeerJS data channel each. The platform multiplexes it: lobby messages and each game's reliable messages share one sequence, so they arrive in order. Unordered game messages skip the reordering. Each message carries the number of its match, so messages from a finished game never reach the next one. The platform pings every second and measures latency. The lobby shows each guest's round trip and whether the connection runs through a relay (TURN) server. A guest that stays silent for 8 seconds or loses its connection reconnects on its own, and the host keeps its slot for 30 seconds. A guest who reloads the page returns to the same slot, recognized by a token kept for the browser tab. A join that fails retries twice and then explains whether the server, the room or the connection to the host failed. While a session runs, the screen stays awake, and pinch or double-tap zoom is blocked everywhere.

## Quick start

1. Install Docker, VS Code and the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension.
2. Open the repository in VS Code and run **Dev Containers: Reopen in Container**.
3. Log in to Claude Code on first start. The login and `node_modules` live in Docker volumes and survive rebuilds.

Run everything inside the Dev Container. Outside it, `npm` fails on purpose.

| Command                   | Purpose                                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`             | Serve the arcade on port 8080 with live reload                                                                                    |
| `npm run verify`          | Format, type, lint and license checks, tests and build                                                                            |
| `npm run verify:affected` | Like `verify`, but tests a game only if its `src/games/` or `tests/specs/games/` folder changed since `BASE_REF` (default `HEAD`) |
| `npm run fix`             | Auto-fix lint and format issues                                                                                                   |
| `npm test`                | Tests only                                                                                                                        |
| `npm run test:affected`   | Tests only, games filtered like `verify:affected`                                                                                 |
| `npm run audit:check`     | Known vulnerabilities in dependencies                                                                                             |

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
