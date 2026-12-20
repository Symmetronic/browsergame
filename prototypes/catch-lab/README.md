# Catch Lab v2 (prototype)

Co-op cat fishing from a plush pier for 1–3 phones. `../catch-lab.html` is the built, self-contained file (three.js and PeerJS inlined) to upload to any static host such as Netlify. HTTPS is needed for motion sensors on iPhone.

| Role   | Does                                                                     |
| ------ | ------------------------------------------------------------------------ |
| Eyes   | Holds the phone up (gyro, or drag), aims the cast, tracks the hooked fish |
| Paw 1  | Swipes ↑ with Paw 2 to cast, taps with Paw 2 to strike, taps its notes   |
| Paw 2  | Same as Paw 1 on the other lane                                          |

One phone opens a pier (4-letter code, invite link `?room=CODE`), others join and claim roles. Free roles stay on the host phone. The host runs the simulation; each paw phone judges its own notes against a synced host clock. The Eyes phone plays the lake ambience and speaks the lines.

| File               | Responsibility                                             |
| ------------------ | ---------------------------------------------------------- |
| `src/main.js`      | Screens, lobby, roles, input, lanes, rendering the snapshot |
| `src/sim.js`       | Host simulation: fish, cast, bite, strike, fight, lines     |
| `src/net.js`       | PeerJS rooms, messages, clock sync                          |
| `src/world.js`     | Plush diorama: materials, fur shells, cat, gull, fish, lake |
| `src/pose.js`      | Over-the-shoulder camera and aim ray                        |
| `src/audio.js`     | Nature ambience, soft game sounds, speech synthesis         |

Build: `NODE_PATH=<dir with three, peerjs and esbuild> node build.mjs`. For local multiplayer tests, `?signal=host:port` points the page at a self-hosted PeerJS server.
