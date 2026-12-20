# Adding a game

This page and `src/kit/` are all you need to read. Do not read other games: they share nothing with yours, and lint stops you from importing them.

## Steps

1. Create `src/games/<id>/` with `<id>` in kebab case.
2. Add `src/games/<id>/manifest.ts`:

   ```ts
   import type * as Game from "#/src/kit/game.ts";

   export const manifest: Game.Manifest = {
     id: "<id>",
     name: "Readable Name",
     description: "One sentence for the lobby.",
     minPlayers: 1,
     maxPlayers: 8,
     load: () => import("#/src/games/<id>/app.ts"),
   };
   ```

3. Add the manifest to `GAMES` in `src/catalog.ts`.
4. Export `start(context: Game.Context): Game.Running` from the module that `load` imports.
5. Add `src/games/<id>/README.md` with the rules, controls and module table of the game.
6. Put tests in `tests/specs/games/<id>/`. `tests/utils/game-network.ts` connects contexts of several players without a network.

## The contract

`start` runs on every player's device when the host presses **Start game**. It receives a `Game.Context`:

| Field         | Meaning                                                                              |
| ------------- | ------------------------------------------------------------------------------------ |
| `root`        | An empty element on top of the page. Render everything inside it.                    |
| `players`     | The people in this match: `{ slot, name }`, slots 0–7. Bots are the game's business. |
| `me`, `host`  | My slot and the host's slot. `me === host` means this side is the authority.         |
| `channels`    | The host gets one channel per guest, a guest gets one channel to the host.           |
| `latency()`   | A guest's round trip to the host in milliseconds, or `null`.                         |
| `onLeave`     | Called with the slot of a player who left during the match.                          |
| `onRejoin`    | Host only: called with the slot of a guest who reconnected. Resend the full state.   |
| `backToLobby` | Ends the match for everyone. Only the host gets it, guests get `null`.               |
| `leave()`     | Leaves the room and returns this player to the menu.                                 |

A `Game.Channel` sends bytes: `send` is reliable and ordered, `sendUnordered` is reliable but may overtake other messages, and the platform skips it while the connection is congested. A guest whose connection drops keeps its slot for 30 seconds. Messages sent meanwhile are lost, and the guest may come back with a freshly loaded game, so the host resends everything that guest needs in `onRejoin`. Messages that arrive before the game calls `onMessage` wait for it. The game defines its own protocol on top; `src/kit/binary.ts` helps to encode it.

`Running.dispose()` must undo everything `start` did: remove elements and listeners, stop timers and animation frames, close audio. The platform calls it when the match ends, when the host leaves and when this player leaves.

## Rules of thumb

- The game owns its look. Inject styles from inside `root`, scoped under a class of the game, and prefix keyframes with the game id. Import a stylesheet as text: `import style from "#/src/games/<id>/style.css";`.
- Players who join during a match wait in the lobby. A game does not need to support joining mid-match.
- If anything in `src/kit/` is missing for a game, extend it there, so other games can use it too.
