# Cat Pier

A cozy co-op fishing game for 1 to 6 players on phones. Two teams of plush cats fish from two piers on the same lake, and the team with the bigger catch wins.

## The game

A match has 3 rounds of 2 minutes. Between rounds, the shop opens for 45 seconds or until every team is ready.

- Each team has three roles. **Eyes** aims the rod by tilting the phone (gyro) or dragging, and keeps a hooked fish inside the circle. **Paw 1** and **Paw 2** cast with a swipe up at the same moment, strike together when the bobber dips, and tap the rhythm notes during the fight.
- A team can play with 1 to 3 phones. The first cat of a team covers every free role. A single phone plays all three roles; then tracking is automatic.
- One team alone plays a practice match.
- The lake is shared. Fish flee from splashes, approach bait and jump now and then. A golden carp is rare and worth the most.
- The score is the total value of caught fish in yarn balls. Spending in the shop does not lower it.
- Shop items last for the match: Lure, Lucky Bait, Strong Line, Long Rod, Fairy Lights, Santa Hat and Snowballs. A snowball snows over the rival team's view during the next round.
- Cosmetics (hats, neck items and fur) stay on the device. Each player's wallet is credited with their team's catch, and cosmetics are bought from it on the setup and shop screens.
- A gull and the fish comment in English with synthesized speech: a pompous royal advisor on success and sarcastic on failure. Speech and the calm nature soundscape play on the Eyes phone of each team.
- Dismissible tips explain each step the first time. Dismissed tips stay hidden.
- Desktops use the arrow keys to look, F and J to tap and R and U to swipe.

## Netcode

The host runs the only authoritative match. About 15 times per second it sends every guest a compact binary snapshot over an unordered channel. The piers are in every snapshot and the fish in every second one; guests smooth fish movement in between. Events such as speech, sounds and catches use JSON over an ordered channel. Guests send look updates at most every 50 ms and their swipes, taps and judgements. Guests sync their clock to the host with ping and pong. Paw phones judge rhythm notes locally against the host clock, so latency does not affect timing. A guest receives about 2 KB/s, a fifth of the earlier JSON snapshots. When a guest reconnects, the host resends the lobby state.

## Modules

| Module               | Responsibility                                                  |
| -------------------- | --------------------------------------------------------------- |
| `manifest.ts`        | Name, player range and lazy entry for the catalog               |
| `game/tuning.ts`     | Lake, piers, teams, species and timing constants                |
| `game/lake.ts`       | Lake geometry: aiming, camera and rod tip positions             |
| `game/fish.ts`       | Fish behavior: wandering, fleeing, biting and jumping           |
| `game/pier.ts`       | One team's fishing state machine: cast, bite, fight, catch      |
| `game/match.ts`      | Rounds, phases, shop and scores of a match                      |
| `game/rhythm.ts`     | Rhythm notes and their judgement during a fight                 |
| `game/shop.ts`       | Match items, prices and effects                                 |
| `game/cosmetics.ts`  | Wardrobe, outfits and the personal wallet                       |
| `game/lines.ts`      | What the gull and the fish say                                  |
| `game/events.ts`     | Phases, steps, events and the snapshot shape                    |
| `session/roles.ts`   | Seats, roles and how free roles are covered                     |
| `session/session.ts` | Host and guest session: lobby, match, clock sync and validation |
| `net/protocol.ts`    | Encoding and validation of all messages                         |
| `view/app.ts`        | Entry point: wiring, input, the frame loop and clean-up         |
| `view/world.ts`      | three.js diorama: lake, piers, fish, sky and effects            |
| `view/models.ts`     | Plush cats, gulls, fish and materials                           |
| `view/look.ts`       | Gyro and drag control of the view                               |
| `view/paws.ts`       | Paw pads and rhythm lanes                                       |
| `view/hud.ts`        | Timer, score, speech bubbles and fight bars                     |
| `view/screens.ts`    | Setup, shop and results screens                                 |
| `view/tips.ts`       | Dismissible tips                                                |
| `view/audio.ts`      | Nature soundscape, game sounds and speech                       |
| `view/storage.ts`    | Wardrobe, tips and mute setting in local storage                |
| `style.css`          | All styles, scoped under `.cat-pier`                            |
