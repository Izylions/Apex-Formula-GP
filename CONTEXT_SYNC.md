# Apex Formula GP (Apex GP 3D) — Context Sync

- **Current Version**: `v1.5.0` (Local Dev — awaiting user preview approval before GitHub publish)
- **Repository**: `https://github.com/Izylions/Apex-Formula-GP` (`main`)
- **Stack**: Modular HTML5 / CSS3 / Vanilla JS + Three.js `r128` (`GLTFLoader`) + **Steam Blender 5.3 `.glb` 3D Asset Pipeline** + PeerJS `1.5.4` (PC & Mobile Landscape, up to `120 FPS` native render with decoupled `60 Hz` fixed-step physics + sub-frame interpolation).

## Module Map
- `index.html` / `mobile.html`: Desktop + auto-routing entry and dedicated mobile landscape entry (`?v=1.5.0`), loads `THREE.GLTFLoader` + `src/core/assets.js`, Paddock Racing Main Menu (`#bCR`, `#bSP`, `#bMP`), Career Paddock Hub (`#s_career`), animated Story Cutscene modal (`#storyModal`), scrollable `UPDATES` modal (`#newsModal`), and `#fbModal` Feedback & Newsletter modal (`FEEDBACK_CFG` anonymized FormSubmit token + GitHub Issue fallback).
- `src/core/assets.js`: `window.ASSETS` non-blocking Blender 5.3 `.glb` preload & cache (`f1_car_v15.glb`, `f1_driver_v15.glb`, 7 `env_*.glb` GPU-instanced prop packs, and on-demand 8-chunk `assets/models/tracks/<id>.glb` track loader), official 2026 11-team PBR material mapper, animated car/driver pivot binding, and safe shared-geometry caching.
- `assets/models/`: Blender 5.3 `.glb` assets (`f1_car_v15.glb` 615 KB, `f1_driver_v15.glb` 90.5 KB, 7 `env_*.glb` props 106 KB total, and `tracks/{sepang,marina,bahrain,spa,silver,monaco,imola,monza,jeddah}.glb`).
- `src/core/data.js`: `APP_VER` (`1.5.0`), `PATCH_HISTORY` (plain-language scrollable timeline), official 2026 `TEAMS` (11), `ROSTERS` (`2026`/`2027`), `TIRES`, `RACE_LENGTHS`, all 9 `TRACKS`, `TRACK_THEMES`, `pitBox(t) = 6 + t * 4`, `drawTrk()`, `drawDrv()`.
- `src/core/career.js`: `CareerManager`, `CAREER_STORY` (6 chapters F2 → F1), `CAREER_GP_CALENDAR` (all 9 circuits), `drawPrincipal()`, animated 60 FPS `#storyCv` video story player (contract signing, Team Principal / Driver / 2nd Driver teammate dialogues, finale fireworks), persistent WDC & WCC points (`apexgp3d.career.v1`).
- `src/core/world.js`: Procedural textures (`TX`) + Sobel PBR normal maps (`TX.aN`, `TX.cfN`, `TX.gN`, `TX.wN`), `Track` spline/elevation/DRS/dynamic safe barriers (`bwL`/`bwR`, `gvL`/`gvR`), 2-lane pit corridor geometry, `mkCar()` & `mkDriver()` (delegate to `ASSETS` Blender models with procedural fallback), `Parts`, `Fireworks`.
- `src/core/engine.js`: `SFX` (deep F1 `V8` synth), `Car` physics/tyres/pit bounds/tyre smoke, `Game` loop, 9-circuit 3D world builder (mounting Blender tracks + instanced Blender trees/palms/pit gantries/pit crew/paddock HQ/city towers/flags), universal 2-lane pit complex + multi-car pit routing, `syncModalStack()` post-race modal overlap guard, Career Hub & 2nd-driver teammate grid spawning (`raceSP`), `ctrlP`/`ctrlAI`/`aiPit`, HUD, menus, and PeerJS STUN/TURN multiplayer.
- `src/core/base.css`, `src/pc/pc.{css,js}`, `src/mobile/mobile.{css,js}`: Platform adapters, touch controls, and responsive fixed-box step menus.

## All 9 Circuits (`pitSide`)
1. **Sepang International Circuit** (`sepang`, `5.543 km`, `ps: +1` right)
2. **Marina Bay Street Circuit** (`marina`, `4.927 km`, 19-turn anti-clockwise Circuit Park Map remake, `ps: -1` left after T18)
3. **Bahrain International Circuit** (`bahrain`, `5.412 km`, `ps: +1` right)
4. **Circuit de Spa-Francorchamps** (`spa`, `7.004 km`, `ps: +1` right)
5. **Silverstone Circuit** (`silver`, `5.891 km`, `ps: +1` right)
6. **Circuit de Monaco** (`monaco`, `3.337 km`, `ps: +1` right)
7. **Autodromo Enzo e Dino Ferrari** (`imola`, `4.909 km`, `ps: +1` right)
8. **Autodromo Nazionale Monza** (`monza`, `5.793 km`, `ps: +1` right)
9. **Jeddah Corniche Circuit** (`jeddah`, `6.174 km`, `ps: +1` right)

## Universal 2-Lane Pit Lane Architecture (`v1.4.2`)
- **Single-File Entry/Exit Chutes**: Smoothly peel from track edge into Fast Travel Lane (guarded at race start by active FIA lifting entry gate + solid concrete pit wall `54+S..58+S`).
- **Fast Travel Lane**: `58+S .. 84+S` (center `71+S`, `80 km/h` limiter & queue spacing via `pitQueueSpeed`).
- **Dedicated Team Pit Boxes / Working Bay**: `84+S .. 114+S` (box center `97+S`, `26u` lateral separation from Fast Travel Lane), `pitBox(0..10) = 6..46`, garages at `114+S`, active crew tucked clear of fast lane.
- **Multi-Car Safety**: Smooth diagonal pull-in/pull-out (`pitTargetOff`), delayed turn-in around occupied preceding boxes, safe release hold (`2.2s` cap), same-team double-stack hold (`5.0s` cap), non-blocking fast-lane flow past parked cars, zero-damage low-speed pit separation, and `inPit`/`hold` multiplayer bitflags (`16`/`32`).

## Cross-Browser Performance & iPhone Safari Compatibility (`v1.4.2`)
- **Zero Live Compositor Readbacks**: Removed `<canvas id="gl">` CSS `filter` and in-race HUD `backdrop-filter: blur()` passes across PC Chrome, Edge, Firefox, and Safari.
- **Lightweight WebGL Pipeline**: `FrontSide` backface-culled `MeshStandardMaterial` (no heavy `clearcoat` shader), `~85%` fewer car shadow-casting meshes, `30 Hz` throttled `shadowMap` refresh, idle particle upload skip, `60 Hz` rAF jitter snap, and early `< 36 FPS` Auto-Perf scaling.
- **iPhone Safari & PWA Fullscreen**: Vendor-prefixed Fullscreen API + `body.ios-fs` immersive fallback, live `visualViewport` `--vvh` height sync, `manifest.json` (`display: "fullscreen"`), `#iosFsTip` Add-to-Home-Screen guide, iPadOS detection, `touchend`/`click` WebAudio unlock, and `roundRect` polyfill.
