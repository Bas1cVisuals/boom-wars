<p align="center">
  <img src="public/icon-192.png" alt="Boom Wars" width="128" height="128">
</p>

<h1 align="center">Boom Wars v3.0</h1>

<p align="center">
  <strong>Realistic Multi-Device 3D Tactical Battle Royale</strong><br>
  Three.js PBR · Layered Web Audio · Touch / Gamepad / PWA · Adaptive GPU/CPU Scaling · playit.gg Multiplayer
</p>

<p align="center">
  <a href="https://bas1cvisuals.github.io/boom-wars/"><strong>▶ Play Live on GitHub Pages</strong></a>
</p>

---

## Features

- **Cross-Platform Native Feel**:
  - Works on **Android, iOS, Windows, Linux, macOS, and ChromeOS**.
  - **Installable PWA** (`manifest.json` + network-first `sw.js` + PNG icons) with safe-area notch padding.
  - **Multi-Touch Controls** (`Auto / Always On / Off`): virtual left thumbstick, right drag look pad, and 15 tactical buttons (`FIRE`, `ADS`, `JMP`, `CRC`, `PRN`, `RLD`, `USE`, `MED`, `FRG`, `SMK`, `MAP`, `BAG`, `CAM`, `L`, `R`).
  - **Gamepad / Controller API** support (Xbox, PlayStation, generic USB/Bluetooth).
- **Adaptive Graphics & Hardware Profiling**:
  - Auto-detects GPU, CPU cores, RAM, OS platform, and software renderers (`LOW / MEDIUM / HIGH / ULTRA`).
  - **HIGH / ULTRA**: PBR `MeshStandardMaterial`, `256px` procedural textures + bump maps, ACES Filmic tone mapping, player-centered `2048px` shadow frustum, sun halo glow, brass shell casings, vehicle sand dust trails.
  - **LOW / Eco**: fast `MeshLambertMaterial`, shadows/bump/shells disabled, reduced particles, adaptive dynamic resolution scaling (`0.65×–2.0×`), geometry disposal on map rebuilds, and `webglcontextlost` recovery.
  - Optional **Perf Telemetry** overlay (`FPS · ms · draw calls · triangles · tier · scale%`).
- **Map-Wide Compatibility**:
  - 450m desert island with 8 named POIs: `TOWNSHIP`, `COMPOUND`, `CROSSROADS`, `AIRFIELD`, `OASIS`, `DOCKS`, `RADIO HILL`, and `OUTPOST`.
  - Interactive Full Tactical Map (`[M]`) with **1×–4× zoom**, drag-to-pan, `A–H / 1–8` sector grid, and synced waypoint pings.
  - Compass bar with heading, sector code, active POI, and ping distance.
- **Full Inventory & Loadout (`[Tab]`)**:
  - **Lv.1–3 Backpacks** (`140 / 200 / 280` capacity) with live carry weight bar.
  - **Weapon Attachments**: Compensator (`−32%` recoil & spread), Extended Mag (`+35%` mag size), and 4× Tactical Scope.
  - 7-slot arsenal (`AKM`, `M416`, `UMP45`, `S12K`, `Kar98k`, `Frag`, `Smoke`), Lv.1–3 Vests & Helmets, First Aid, Bandage, Energy Drink, Painkiller, Boost Bar, and **Nearby Ground Loot** tap-to-pick-up list.
- **PUBG-Style Pacing & Audio**:
  - **BLITZ (~4m)**, **STANDARD (~8m)**, or **FULL (~14m)** with 20 / 36 / 60 fighters, Red Zone artillery, supply airdrops, TPP/FPP toggle (`V`), Stand/Crouch/Prone, and Q/E lean.
  - Layered procedural Web Audio with canyon echo tails, surface-aware footsteps, vehicle engine + turbo + horn, blue-zone hum, and red-zone whistles.

---

## Repository Structure

```text
boom-wars/
├── .github/workflows/
│   ├── pages.yml            # GitHub Pages auto-deploy (public/)
│   └── ci.yml               # Syntax & ES module checks on push/PR
├── .gitattributes           # Consistent LF line endings across Windows/Linux/macOS
├── package.json             # Zero external dependencies (npm start / npm run check)
├── start_server.bat         # One-click Windows server launcher
├── README.md
├── server/
│   ├── server.js            # HTTP static server + WebSocket upgrade + /health
│   ├── room.js              # Authoritative room, lobby, zone, airdrop & red zone sync
│   └── ws.js                # Zero-dependency RFC 6455 WebSocket helper
└── public/
    ├── index.html           # Tabbed UI, PWA meta tags, overlays
    ├── manifest.json        # Installable PWA manifest
    ├── sw.js                # Network-first Service Worker
    ├── icon-192.png         # App icon (192×192)
    ├── icon-512.png         # App icon (512×512)
    ├── apple-touch-icon.png # iOS Home Screen icon (180×180)
    ├── favicon-64.png       # Browser favicon (64×64)
    ├── css/style.css        # Responsive tactical theme + mobile/touch HUD
    └── js/
        ├── config.js        # Constants, POIs, weapons, loot metadata, grid sectors
        ├── settings.js      # localStorage settings & career stats
        ├── hardware.js      # OS/GPU/CPU profiler & AdaptiveScaler
        ├── controls.js      # Multi-touch controls & Gamepad controller
        ├── audio.js         # Layered procedural Web Audio engine
        ├── textures.js      # Procedural diffuse + bump/height CanvasTextures
        ├── world.js         # Island builder, PBR materials, lighting, atmosphere
        ├── physics.js       # Spatial grid, DDA raycasting, OBB vehicles, A* nav
        ├── entities.js      # Avatars, loot, gear/attachment helpers, vehicles, airdrops
        ├── ai.js            # Archetype bots (zone, red zone, grenades, vehicles)
        ├── net.js           # WebSocket client with auto-reconnect & RTT check
        ├── hud.js           # Cached minimap, zoomable tactical map, inventory, killfeed
        └── main.js          # Core loop, combat, shell casings, input, match flow
```

---

## Play Online With Friends (`playit.gg`)

1. Start the local zero-dependency server:
   - Windows: double-click **`start_server.bat`**
   - Linux / macOS / Windows terminal:
     ```bash
     npm start
     ```
2. Point your **playit.gg** tunnel (`wap-antiques.tun.ply.gg`) to `127.0.0.1` port **`8080`**.
3. Open **https://bas1cvisuals.github.io/boom-wars/** (or `http://localhost:8080` locally).
4. Go to **FRIENDS** → enter Callsign → **CREATE / JOIN ROOM** → share **COPY INVITE** link (`?room=CODE`).
5. Pick Solo vs All or Squad, Bot Backfill, Red Zone, and Friendly Fire → **READY UP** → Host clicks **START MATCH (HOST)**.

> **Solo Mode**: Open [https://bas1cvisuals.github.io/boom-wars/](https://bas1cvisuals.github.io/boom-wars/) directly and tap **DEPLOY TO OUTPOST** — no server required.

---

## Controls

| Action | Keyboard / Mouse | Gamepad |
|---|---|---|
| Move / Drive | `W A S D` | Left Stick |
| Look / Aim | `Mouse` (`RMB` ADS / 4× Scope) | Right Stick (`LT` ADS) |
| Fire | `LMB` | `RT` |
| Jump / Eject / Brake | `Space` | `A` |
| Crouch / Prone | `C` or `Ctrl` / `Z` | `B` / D-Pad Down |
| Lean Left / Right | `Q` / `E` | `LB` / `RB` |
| Sprint / Vehicle Turbo | `Shift` | `L3` |
| Reload | `R` | `X` |
| Weapons / Frag / Smoke | `1–7` (`G` frag, `T` smoke) | `Y` (cycle) |
| First Aid / Bandage / Drink / Painkiller | `H` / `B` / `J` / `K` | D-Pad Up |
| Vehicle Enter/Exit / Horn | `F` | D-Pad Right |
| TPP / FPP Camera | `V` | `R3` |
| Tactical Map (zoom/pan/ping) | `M` | `Back / View` |
| Inventory & Nearby Loot | `Tab` | D-Pad Left |
| Chat / Pause | `Enter` / `P` or `Esc` | `Start` |

---

## Player Data Protection & Privacy

- **Privacy Policy**: [public/privacy.html](public/privacy.html) (GDPR / India DPDP / CCPA aligned).
- **First-launch consent banner**: Essential Only / Accept choice persisted in `localStorage`.
- **Settings → Privacy & Data Protection**:
  - Toggle multiplayer callsign sharing & anonymous diagnostics (off by default).
  - **Export My Data (JSON)** with SHA-256 integrity checksum.
  - **Delete All Data** (wipes settings, stats, coins, skins, caches, and EOS session).
- **Server hardening**: Security HTTP headers (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`), callsign sanitization, and per-connection WebSocket rate limiting (60 msgs/s).

---

## Epic Online Services (EOS) Integration

Boom Wars includes a real **OAuth 2.0 + PKCE** client adapter (`public/js/eos.js`) and secure server-side token exchange (`server/eos_proxy.js`). Client secrets are **never** sent to browsers or native apps.

1. Create a product & client in the [Epic Games Developer Portal](https://dev.epicgames.com/portal/).
2. Copy `.env.example` to `.env` (or set environment variables on your host server):
   ```bash
   EOS_PRODUCT_ID=...
   EOS_SANDBOX_ID=...
   EOS_DEPLOYMENT_ID=...
   EOS_CLIENT_ID=...
   EOS_CLIENT_SECRET=...
   EOS_REDIRECT_URI=https://bas1cvisuals.github.io/boom-wars/
   ```
3. Start the server (`npm start`) — `/api/eos/config` and `/api/eos/token` activate automatically.

---

## Native Android (`.apk`) & Windows (`.exe`) Apps

### Android App (Capacitor)
- Config: `capacitor.config.json` (`com.bas1cvisuals.boomwars`, targets `public/`).
- **Build in the cloud (no local Android SDK needed)**: Go to **GitHub → Actions → Build Android APK (Capacitor) → Run workflow**, then download the **`boom-wars-android-apk`** artifact (`app-debug.apk`).
- **Build locally** (requires Android Studio / SDK):
  ```bash
  npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
  npx cap add android && npx cap sync android && npx cap open android
  ```

### Windows Desktop App (Electron)
- Wrapper: `desktop/main.js`, `desktop/preload.js`, `desktop/package.json` (hardware GPU acceleration enabled, sandboxed `contextIsolation: true`, `nodeIntegration: false`, `F11` fullscreen).
- **Build in the cloud**: Go to **GitHub → Actions → Build Windows Installer (Electron) → Run workflow**, then download the **`boom-wars-windows-exe`** artifact (NSIS installer & portable `.exe`).
- **Build locally**:
  ```bash
  cd desktop && npm install && npm run build:win
  ```
