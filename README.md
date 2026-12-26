# Boom Wars v3.0 — Tactical Battle Royale (Multi-File + Multiplayer)

A modular, PUBG-inspired 3D battle royale built with Three.js, layered procedural Web Audio, dynamic weather/time-of-day, Red Zone artillery, supply airdrops, and a **zero-dependency Node.js WebSocket multiplayer server** ready for **playit.gg**.

---

## Folder Structure

```text
dustline-pubg/
├── package.json             # npm start script (zero external dependencies!)
├── start_server.bat         # One-click Windows launcher
├── README.md                # Setup, playit.gg guide, controls
├── server/
│   ├── server.js            # HTTP static server + WebSocket upgrade + /health
│   ├── room.js              # Authoritative room, lobby, zone, airdrop & red zone sync
│   └── ws.js                # Clean RFC 6455 WebSocket framing helper
└── public/
    ├── index.html           # Semantic markup + tabbed UI (Play, Friends, Settings, Stats, Keys)
    ├── css/style.css        # Tactical responsive UI theme
    └── js/
        ├── config.js        # Constants, POIs, 7 weapons, gear tiers, paces, defaults
        ├── settings.js      # localStorage settings & career stats manager
        ├── audio.js         # Layered procedural Web Audio (echoes, surfaces, zone hum)
        ├── textures.js      # Procedural CanvasTexture generators (sand, grass, road, metal, water, sky)
        ├── world.js         # 450m island, 8 POIs, sky dome, clouds, birds, swaying trees, dust
        ├── physics.js       # Spatial grid, 2D DDA raycasting, smoke occlusion, OBB vehicles, A* nav
        ├── entities.js      # Avatars, lean/stance/gear visuals, loot, vehicles, airdrops
        ├── ai.js            # Archetype bots (zone rotate, red zone flee, grenade dodge, vehicle AI)
        ├── net.js           # WebSocket multiplayer client (auto wss/ws + reconnect info + RTT ping)
        ├── hud.js           # Cached minimap, full tactical map [M], inventory [Tab], killfeed
        └── main.js          # Core game loop, TPP/FPP camera, lean/prone/crouch, input, match flow
```

---

## How to Play With Friends via `playit.gg` (`wap-antiques.tun.ply.gg`)

1. **Start the server on your PC**:
   - Double-click **`start_server.bat`**, OR run:
     ```powershell
     node server/server.js
     ```
   - It listens on `0.0.0.0:8080` and serves both the game web page and WebSocket endpoint (`/ws`) on the same port.
2. **Configure your playit.gg tunnel**:
   - Point your playit.gg tunnel (`wap-antiques.tun.ply.gg`) to local address `127.0.0.1` port **`8080`**.
   - Test that it's live by opening `https://wap-antiques.tun.ply.gg/health` — you should see `{"ok":true,...}`.
3. **Host & invite friends**:
   - Open `https://wap-antiques.tun.ply.gg` (or `http://localhost:8080` on your host PC).
   - Open the **FRIENDS** tab → enter your Callsign → click **CREATE / JOIN ROOM**.
   - Click **COPY INVITE** and send the link to your friends (it auto-fills `?room=CODE`!).
   - Choose **Solo vs All** or **Squad (Friends)**, **Bot Backfill** (fills empty slots up to 20/36/60 fighters), **Red Zone**, and **Friendly Fire**.
   - Friends click **READY UP**, then you click **START MATCH (HOST)**.

> **No internet / Solo test**: Just run `start_server.bat`, open `http://localhost:8080`, and click **DEPLOY TO OUTPOST** on the **PLAY** tab.

---

## What Makes It Like PUBG

- **Longer Tactical Match Pacing**: Choose **BLITZ (~4m)**, **STANDARD (~8m)**, or **FULL PUBG (~14m)** with 5–6 shrinking safe-zone phases and randomized target centers.
- **Bigger Island (8 POIs)**: `TOWNSHIP`, `COMPOUND`, `CROSSROADS`, `AIRFIELD` (with runway & hangar), `OASIS` (lush grass & pond), `DOCKS` (shipping yard), `RADIO HILL` (blinking beacon), and `OUTPOST`.
- **7-Slot Arsenal**: `AKM`, `M416`, `UMP45`, `S12K Shotgun` (8 pellets), `Kar98k` (4× scope + rangefinder), `Frag Grenade` (trajectory arc + warning beep), and `Smoke Grenade` (real opaque sight-blocking clouds).
- **3 Stances + Corner Peeking + Camera Toggle**: Stand, Crouch (`C` / `Ctrl`), Prone (`Z`), Lean Left/Right (`Q` / `E`), and **TPP / FPP** toggle (`V`).
- **Armor & Medical Boost System**: **Lv.1–3 Vests & Helmets**, First Aid (`H`), Bandage (`B`), **Energy Drink** (`J`), and **Painkiller** (`K`) that fill the **Boost Bar** for passive HP regeneration and bonus sprint speed!
- **Red Zone Artillery** & **Mid-Match Supply Airdrops** with flare smoke columns and cyan map markers.
- **Full Tactical Map (`M`)** with click-to-ping waypoints synced with teammates, **Inventory (`Tab`)**, **Chat (`Enter`)**, and **Live Stats / Debrief**.
- **Rich Sound Design**: Layered gunshots with canyon slapback echo tails, Kar98k bolt cycles, S12K pump racks, brass casing clinks, surface-aware footsteps (sand / road / wood interior), wind shifts, blue-zone electric hum, red-zone falling whistles, multi-harmonic vehicle engine + turbo boost + horn, energy drink fizz, headshot dinks, and armor crack cues.
