# Apex GP v1.5.0 — Audio Analysis & Web Audio DSP Specification

## 1. Overview & Reference Acquisition Status

Requirement **R5** specifies an overhaul of Apex GP's engine, gear-shift, crash, passing-car, trackside, and crowd audio informed by two YouTube reference videos:

1. **Reference 1 (`LEEtU0os8h4`)**: *F1 Engine Sounds - 10 Hours of Soothing V6 Turbo-Hybrid Onboard ASMR* — onboard 1.6L 90-degree V6 Turbo-Hybrid acoustics across idle, low-speed/pit, full-throttle acceleration, upshifts, downshifts, and impacts.
2. **Reference 2 (`LgXjQG01EFg`)**: *F1 Race Car Passing 2 Sound Effect (Free To Use)* — trackside Formula 1 pass-by acoustics featuring smooth Doppler pitch shift, stereo L/R sweep, broadband aerodynamic air-whoosh, wall/barrier reflections, and grandstand crowd ambience.

### Sandbox Reference Acquisition Probe
Direct clip extraction from YouTube is blocked in this offline/sandboxed environment. All acquisition attempts were probed and verified:

| Probe / Tool | Command / Target | Observed Result |
|---|---|---|
| Node `fetch` | `https://www.youtube.com/watch?v=LEEtU0os8h4` | `ERR ENOTFOUND` (DNS / outbound network blocked) |
| Node `fetch` | `https://www.youtube.com/watch?v=LgXjQG01EFg` | `ERR ENOTFOUND` (DNS / outbound network blocked) |
| CLI extractors | `yt-dlp`, `youtube-dl`, `ffmpeg`, `ffprobe` | Absent from `PATH` (`NOT FOUND`) |
| `curl.exe -k` / `Invoke-WebRequest` | HTTPS probe to YouTube | TLS error / `curl.exe` exit `60` / `HTTP 403` |

Per **R5** ("falling back to synthesis matched to the video analysis if download or access is blocked"), `src/core/audio.js` implements a **matched zero-asset Web Audio API DSP synthesis engine** calibrated to 1.6L V6 Turbo-Hybrid onboard acoustics (`LEEtU0os8h4`) and physical trackside Doppler/reflection/crowd acoustics (`LgXjQG01EFg`), with zero runtime network or external audio file dependencies for race SFX.

---

## 2. Legacy (`src/core/engine.js:21-126`) vs. v1.5.0 (`src/core/audio.js`) Architecture Delta

| Subsystem | Legacy `Sfx` (`src/core/engine.js:21-126`) | v1.5.0 `Sfx` (`src/core/audio.js`) |
|---|---|---|
| **Engine Firing Fundamental** | `fr = 68 + r * 178` Hz (`68–246 Hz`), tuned for deep V8 rumble. | `RPM = 3800 + rNorm * 9700` (`3,800–13,500 RPM`), 4-stroke V6 firing fundamental `f_fire = RPM / 20` (`190–675 Hz`; `~177.5 Hz` pit idle). |
| **Oscillator Stack** | 3 sawtooth (`0.502x`, `1.0x`, `1.008x`) + 1 triangle (`1.498x`). | 5-oscillator V6 harmonic stack: `0.501x` (saw), `1.000x` (saw), `1.498x` (tri), `2.004x` (saw), `2.996x` (tri) + `16 Hz` idle combustion chop LFO. |
| **Filter & Waveshaper Chain** | `tanh(x*2.4)` (`2x`), peaking `260 Hz (+6 dB)`, LP `680 Hz`, **`highshelf` `1650 Hz` at `-16 dB`** (heavily attenuates turbo/ERS whine). | Static `tanh(x * 2.2)` (`2x` oversampled) with throttle-driven `preShaper.gain = 0.85 + 0.35 * th`, peaking `280 + rNorm*520 + th*90 Hz (+5.5 dB)`, LP `580..4950 Hz`, **`highshelf` `4500 Hz` at `-6 dB`** (preserves turbo spool & MGU-K air while preventing harsh aliasing). |
| **Turbo & MGU-K Layers** | ERS only boosts LP `+160 Hz` and master gain `+0.016`. | Dedicated compressor whine (`2,500–6,500 Hz` with asymmetric spool lag), idle turbo flutter / throttle-lift blow-off, and MGU-K electric whine (`780–3,400 Hz` on low gear, ERS deploy, and regen braking). |
| **Aerodynamic Wind** | Absent. | Speed-squared (`(spd / 500)^2`) bandpass wind rush (`380–1,330 Hz`). |
| **Gear Shifts (`shift(up)`)** | Single `65–95 ms` bandpass noise burst (`340 Hz` up / `520 Hz` down). | Debounced (`>= 55 ms`): **Upshift** applies `~45 ms` ignition-cut gain dip (`1.0 -> 0.12 -> 1.0`) + `320 Hz` exhaust pop + `140->65 Hz` sub-thump; **Downshift** adds throttle-blip pitch sweep (`1.0x -> 1.28x -> 1.05x`), overrun `burG` spike, and 2–3 staggered crackle pops. |
| **Crash (`crash(v, severity)`)** | Single `400 ms` `900 Hz` lowpass noise burst ignoring `severity`. | 4-layer severity-scaled impact: sub-bass chassis thud (`90->42 Hz`), carbon/metallic crunch (`850–1,400 Hz` BP + `1,800 Hz` HP filtered white noise burst), `4 + round(sev*4)` staggered debris scatter grains, and post-impact tyre screech decay. |
| **Passing / Trackside / Crowd** | Absent. | 4-voice pooled Doppler pass-by synth with hysteresis & cooldown, right-vector stereo panning, aero air-whoosh, `16 ms` barrier/wall/tunnel reflection slap, overhead gantry air-slap, and dynamic crowd ambience bed. |
| **Master Dynamics & Lifecycle** | Direct connect to `A.destination`; no `stop()`, `update()`, or `setVol()`. | `DynamicsCompressorNode` (`-14 dB`, `4:1`) master bus (`engBus` + `fxBus`), throttled `_resume()` (`suspended`/`interrupted`), `_createPanner` fallback chain, `update(car, dt)`, `setVol()`, `silenceRace()`, and `stop()`. |

---

## 3. Game-to-Acoustic Unit Mapping & Coordinate Frame

Derived directly from `src/core/world.js:74` (`sc = (d.len * 1000 / 0.2) / cum[M]`) and `src/core/engine.js:169-199`:

| Quantity | Formula / Value | Notes |
|---|---|---|
| **Spatial Scale** | `1 world unit = 0.2 m` (`5 units = 1 m`) | Verified via `world.js:74` and pit distance `(pitBox - pu) * 3.6 m`. |
| **Speed Conversion** | `v_mps = spd * 0.2` (`m/s`), `kmh = spd * 0.72` | Pit limiter `spd = 111` corresponds to `22.2 m/s` (`~80 km/h`). |
| **Speed of Sound** | `c = 343 m/s = 1715 world units/s` | Exact physical constant used in Doppler equation. |
| **Normalized Speed** | `spdNorm = clamp(spd / 500, 0, 1.1)` | `spd = 500` corresponds to `360 km/h` (`100 m/s`). |
| **Car Forward Vector** | `fx = cos(a)`, `fy = sin(a)` | Track plane `(x, y)` maps to 3D `(x, z)`. |
| **Car Right Vector** | `rx = -sin(a)`, `ry = cos(a)` | Used for lateral velocity `vl` and stereo pan sign (`< 0` left, `> 0` right). |
| **Engine RPM Mapping** | `rNorm = clamp((r - 0.3) / 0.7, 0, 1)`; `RPM = 3800 + rNorm * 9700` | Spans `3,800 RPM` idle to `13,500 RPM` redline (`3,550 RPM` pit-idle floor when `r < 0.3`). |
| **V6 Firing Fundamental** | `f_fire = (RPM / 60) * 3 = RPM / 20` Hz | `190 Hz` @ 3,800 RPM up to `675 Hz` @ 13,500 RPM. |
| **Gear Speed Thresholds** | `UP = [70, 120, 170, 225, 280, 335, 395, 520]` | 8 forward gears derived when `car.gear` is omitted in `update(car, dt)`. |

---

## 4. Reference 1 (`LEEtU0os8h4`) — 1.6L V6 Turbo-Hybrid Onboard DSP Spec

### 4.1 Harmonic Stack, Waveshaper & Filter Chain

| Stage | Node / Type | Parameters & Dynamic Law | Acoustic Role |
|---|---|---|---|
| `oSub` | `OscillatorNode('sawtooth')` | `f = f_fire * 0.501`, `gain = 0.42` | Sub-order crankshaft rumble |
| `o1` | `OscillatorNode('sawtooth')` | `f = f_fire * 1.000`, `gain = 0.80` | Primary 4-stroke V6 firing fundamental |
| `o15` | `OscillatorNode('triangle')` | `f = f_fire * 1.498`, `gain = 0.36 * (0.55 + 0.45 * th)` | 90-degree V6 crank rasp |
| `o2` | `OscillatorNode('sawtooth')` | `f = f_fire * 2.004`, `gain = 0.32 * (0.40 + 0.60 * rNorm)` | 2nd firing order metallic bite |
| `o3` | `OscillatorNode('triangle')` | `f = f_fire * 2.996`, `gain = 0.18 * rNorm * (0.5 + 0.5 * th)` | Upper-RPM turbine/exhaust scream |
| `lfoChop` | `OscillatorNode('sine')` -> `preShaper.gain` | `16 + 6 * rNorm` Hz, depth `0.14 * (1 - clamp(rNorm/0.18, 0, 1)) * (1 - th)` | Rough rhythmic idle combustion chop |
| `shaper` | `WaveShaperNode` (`oversample: '2x'`) | `tanh(x * 2.2)` transfer curve, pre-gain scaled by `0.85 + 0.35 * th` | Exhaust manifold saturation |
| `body` | `BiquadFilterNode('peaking')` | `freq = 280 + rNorm * 520 + th * 90` Hz, `Q = 1.6`, `gain = +5.5 dB` | Cockpit/airbox formant body |
| `f` | `BiquadFilterNode('lowpass')` | `freq = 580 + th * 1850 + rNorm * 2100 + (ers ? 420 : 0)` Hz, `Q = 1.1` | Throttle & load brightness opening |
| `hc` | `BiquadFilterNode('highshelf')` | `freq = 4500 Hz`, `gain = -6 dB` | Replaces legacy `-16 dB @ 1650 Hz` so turbo/harmonics breathe |
| `engDipGain` | `GainNode` | Nominal `1.0`; dips to `0.12` on upshift | Seamless ignition-cut torque gap |

### 4.2 All 6 Required Driving & Impact Regimes

| Regime | Trigger / State | DSP Behaviour & Key Frequencies |
|---|---|---|
| **1. Idle / Grid** | `3,800–4,200 RPM` (`r ≈ 0.28–0.34`, low `th`) | `f_fire = 190–210 Hz`; `16 Hz` `±14%` combustion chop modulates `preShaper.gain`; `9–12 Hz` modulated `1,400–1,900 Hz` turbo idle flutter on `turboAirG` (`~0.008 * v`). |
| **2. Slow Driving / Pit / Low Gear** | `4,500–7,500 RPM` (`r ≈ 0.37–0.57`, partial `th`) | Warm `280–450 Hz` exhaust formant; MGU-K electric whine (`oMguk` `780–2,400 Hz`, `Q = 6.0` bandpass) clearly audible alongside muted exhaust; light `2,500–3,600 Hz` turbo spool. |
| **3. Acceleration / High Speed** | `8,000–13,500 RPM` (`r ≈ 0.60–1.00`, high `th`) | Full 5-oscillator stack; `lowpass` opens up to `4,950 Hz`; asymmetric turbo spool (`tau_up = 0.10 s`, `tau_down = 0.22 s`) sweeps `2,500–6,500 Hz`; ERS boosts MGU-K (`+420 Hz`, `+0.032` gain); aerodynamic wind rush scales with `(spd / 500)^2` (`380–1,330 Hz`). |
| **4. Upshift (`shift(true)`)** | Gear increase (`spd > 35` or explicit call, debounced `>= 55 ms`) | `engDipGain` ignition cut (`1.0 -> 0.12` over `8 ms`, hold `22 ms`, recover `1.0` over `18 ms`) + `50 ms` `320 Hz` (`Q = 1.4`) exhaust pop + `40 ms` `140 -> 65 Hz` pneumatic actuator sub-thump + RPM step-down into next gear. |
| **5. Downshift (`shift(false)`)** | Gear decrease (`spd > 35` or explicit call, debounced `>= 55 ms`) | Sawtooth throttle-blip rev-match (`f_fire -> 1.28*f_fire -> 1.05*f_fire` over `75 ms`) + `burG` overrun spike + `2–3` staggered `20–30 ms` `350–750 Hz` exhaust crackle pops; off-throttle `th < 0.10 && r > 0.40` maintains `230 Hz` overrun burble. |
| **6. Crash (`crash(v, severity)`)** | Impact (`sev = clamp(severity ?? v, 0.08, 1)`) | **4-layer impact**: **(1)** Sub-bass chassis thud (`sine` `90 -> 42 Hz`, `0.20 s`, `0.45 * sev`); **(2)** Carbon/metallic crunch (`850–1,400 Hz` BP + `1,800 Hz` HP filtered white noise, `0.28 s`, `0.38 * sev`); **(3)** `4 + round(sev * 4)` staggered debris scatter grains (`1.6–4.2 kHz`, `Q = 3.5`, `t + 0.04..0.38 s`); **(4)** Post-impact tyre screech decay (`1,650 Hz` BP, `Q = 2.0`, `t + 0.06..0.50 s`). |

---

## 5. Reference 2 (`LgXjQG01EFg`) — Trackside & Passing Car Acoustics DSP Spec

### 5.1 Passing Cars (`updatePassing`)

- **Pooled Voice Bank**: `4` pre-allocated passing voices created in `init()` (zero per-frame node allocation). Each voice routes `(osc1[saw, 1x] + osc2[tri, 1.498x]) -> engLP(1600 Hz) -> engGain` and `whooshSrc[loop] -> whooshBP(Q=1.1) -> whooshGain` into a shared per-voice `_createPanner(A)` -> `fxBus`.
- **Voice Assignment, Hysteresis & Cooldown**:
  - Evaluates non-player active cars (`!c.dnf && !c.hold`).
  - Enter threshold `MAX_DIST_ENTER = 480` world units (`96 m`), exit threshold `MAX_DIST_EXIT = 550` world units (`110 m`), `0.85x` distance score bonus for currently assigned cars to prevent voice thrashing, and `0.60 s` cooldown on voice release.
- **Physical Doppler & Spatial Equations**:
  - Displacement & radial unit vector: `dx = c.x - P.x`, `dy = c.y - P.y`, `distUnits = hypot(dx, dy)`, `distM = distUnits * 0.2`, `ux = dx / max(distUnits, 0.01)`, `uy = dy / max(distUnits, 0.01)`.
  - Velocity fallback when `vx`/`vy` omitted: `vx = cos(a) * spd`, `vy = sin(a) * spd`.
  - Relative radial velocity (`m/s`, `< 0` approaching, `> 0` receding):
    `v_radial = ((c.vx - P.vx) * ux + (c.vy - P.vy) * uy) * 0.2`.
  - **Doppler Ratio** (`c = 343 m/s`):
    `doppler = 343 / clamp(343 + v_radial, 343 * 0.35, 343 * 1.8)`
    Emitted fundamental `f_emit = 190 + clamp((cRpm - 0.3) / 0.7, 0, 1) * 485`; voice outputs `f' = f_emit * doppler` (`osc1`) and `1.498 * f_emit * doppler` (`osc2`).
  - **Stereo Pan** via player right vector `(rx, ry) = (-sin(P.a), cos(P.a))`:
    `pan = clamp((dx * rx + dy * ry) / max(distUnits, 25), -1, 1)`.
  - **Distance Attenuation**:
    `distGain = (1 / (1 + Math.pow(distM / 18, 1.6))) * clamp(1 - distM / 110, 0, 1)`.
  - **Approach-to-Recede Aero Air-Whoosh**:
    `v_rel_mps = hypot(c.vx - P.vx, c.vy - P.vy) * 0.2`;
    `proxWhoosh = exp(-pow(distM / 9.5, 2)) * clamp(v_rel_mps / 45, 0, 1.4)`;
    `whooshBP.frequency = clamp(820 - v_radial * 10.5, 280, 1600)` (sweeps down from `~1,450 Hz` on approach through `820 Hz` at pass to `~340 Hz` receding).

### 5.2 Trackside Reflections, Overhead Gantries & Crowd Ambience

| Feature | Track Telemetry Inputs | DSP Signal & Behaviour |
|---|---|---|
| **Barrier / Wall / Tunnel Reflection** | `T.bwAt(idx, ±1)` clearances `(clrL, clrR)` in meters, `T.tun` tunnel wrap `[start, len]`, `T.pitOff(idx)` | `engBus` tap -> `DelayNode(0.016 s)` (`16 ms` slap) -> `wallBP` (`720 Hz`, `520 Hz` in tunnel, `Q = 1.2`) -> `wallPan` (panned toward closer wall `clamp((clrL - clrR)/10, -1, 1)`) -> `wallG`; paired with `wallWhooshG` canyon air-rush (`480 + spdNorm*700 Hz`). Tunnel boosts `wallProx >= 0.88`. |
| **Overhead Gantry / Bridge Air-Slap** | `track.acousticZones?.gantries` or fallback `[0, ...T.dz midpoints]` | Triggers one-shot `160 ms` bandpass noise sweep (`920 -> 260 Hz`, `Q = 1.6`, gain `0.09 * spdNorm * sv`) when player crosses within `±2` segments at `spd > 140` (`> 100 km/h`). |
| **Crowd Ambience Bed** | `track.acousticZones?.stands` or fallback start/pit straight (`idx < 45 || idx > N - 45`) & slow corners (`T.vl[idx] < 240`), plus battle distance & position changes | Looping noise -> dual parallel formants (`420 Hz Q=1.3`, `980 Hz Q=1.8`) + `0.32 Hz` `±18%` organic swell LFO -> `crowdG`. Excitement (`_crowdExcite`, decaying `exp(-dt * 0.45)`) boosts on overtakes (`+0.5`) and close battles (`nearestDistM < 12 m`). |

---

## 6. `Sfx` Public API & `engine.js` Integration Contract

`src/core/audio.js` exports `Sfx` globally (`window.Sfx = Sfx`) and via CommonJS (`module.exports = Sfx`) with zero external runtime dependencies.

| Member / Method | Signature | Behaviour & Compatibility |
|---|---|---|
| **State Properties** | `ev`, `sv`, `mu`, `mus`, `mode`, `bgm`, `A` | Preserved defaults (`ev=0.7`, `sv=0.7`, `mu=false`, `mus=true`, `mode='v8'`, `bgm=null`, `A=null`). |
| `init()` | `init()` | Creates/resumes `AudioContext \|\| webkitAudioContext` (supports `'suspended'` and `'interrupted'`), allocates master compressor, `engBus`, `fxBus`, continuous synth layers, 4 passing voices, reflection & crowd buses. Safe no-op if `AudioContext` is absent. |
| `setVol(...)` | `setVol(v)` / `setVol(ev, sv)` / `setVol({ ev, sv, mu, mus })` | Clamps `[0, 1]`, updates `ev`, `sv`, `mu`, `mus`, `bgm.volume`, and bus gains smoothly. |
| `engine(...)` | `engine(r, th, v, ers, dt)` | Legacy-compatible continuous V6+turbo+MGU-K+wind+burble update. |
| `update(car, dt)` | `update(car, dt)` | M4 high-level per-frame driver update: sanitizes `car` (`null`/partial safe), calls `engine`, `brake`, `screech`, and debounced gear-shift detection. |
| `shift(up)` | `shift(up)` | Upshift ignition-cut + pop/thump or downshift blip + overrun crackle (`>= 55 ms` debounce). |
| `brake(v)` / `screech(v)` | `brake(v)`, `screech(v)` | Smoothed carbon-brake squeal and scrubbed-tyre screech. |
| `crash(v, severity)` | `crash(v, severity)` | 4-layer severity-scaled collision audio (`severity` defaults to `v`). |
| `beep(...)` | `beep(hi)` / `beep(f, d, v)` | Supports boolean `hi` (`true -> 1200 Hz`, `false -> 660 Hz`) and legacy 3-argument `(freq, dur, vol)` calls. |
| `gun()`, `fanfare()`, `firework()` | `gun()`, `fanfare()`, `firework()` | Preserved race pit-gun, victory fanfare, and celebration fireworks. |
| `playTheme(mode)`, `music(on)` | `playTheme(mode)`, `music(on)` | Preserved `assets/music/theme.mp3` + synth theme fallback (`'intro'`, `'outro'`, `'off'`), safe in headless environments without `Audio`/`document`. |
| `updatePassing(...)` | `updatePassing(playerCar, allCars, track, dt)` | Updates 4-voice Doppler pass-by pool, wall/tunnel `16 ms` slap, gantry air-slaps, and crowd ambience. |
| `silenceRace()`, `stop()` | `silenceRace()`, `stop()` | `silenceRace()` ramps all continuous race buses to `0` in `35 ms` and clears voice assignments; `stop()` also pauses `bgm`, clears timers, stops/disconnects all continuous nodes, and resets `_nodesReady = false` for clean re-`init()`. |

### `engine.js` Integration Points (M5)
- Load `<script src="src/core/audio.js?v=1.5.0"></script>` before `engine.js` in `index.html` and `mobile.html`.
- In `Game.update(dt)`, replace inline engine/brake/screech calls with `this.sfx.update(P, dt)` and `this.sfx.updatePassing(P, this.cars, this.T, dt)`.

---

## 7. Performance Budget, Error-Safety & Verification Checklist

- **Steady-State Allocation Budget**: **0 per-frame Web Audio node allocations** during continuous driving (`engine`/`update`/`brake`/`screech`/`updatePassing` only update `AudioParam` targets on pre-allocated nodes).
- **Transient Allocation Cap**: Short-lived nodes are created only on discrete events (`shift`, `crash`, `gun`, `beep`, `fanfare`, `firework`, gantry air-slap) and auto-stopped cleanly.
- **Anti-Click & Error Safety**:
  - All continuous gain/frequency ramps use `setTargetAtTime` or `cancelScheduledValues` + `linearRampToValueAtTime`.
  - `_createPanner(A)` cleanly degrades from `StereoPannerNode` -> `PannerNode('equalpower')` -> `ChannelMergerNode` -> `GainNode` pass-through.
  - Every public method validates `NaN`/`Infinity`/`null` inputs via `_num`/`_clamp` and guards Web Audio calls in `try/catch`.
- **Verification Checklist**:
  1. `node --check src/core/audio.js` passes with zero syntax errors.
  2. Headless Node verification with mock `AudioContext` passes:
     - `init()` with standard `AudioContext`, missing `StereoPannerNode`, `'suspended'`/`'interrupted'` resume, and missing `AudioContext` (no-throw).
     - `setVol` single-arg, dual-arg, and object-arg variants.
     - `update(car, dt)` across idle, slow driving, high-speed + ERS, braking, scrubbing, `null`, and `NaN`/`Infinity`.
     - `shift(true)`, `shift(false)`, `crash(0.9, 0.85)`, `gun()`, `beep(true)`, `beep(false)`, `beep(980, 0.08, 0.3)`, `fanfare()`, `firework()`.
     - `updatePassing`: Doppler frequency ratio `> 1` on approach and `< 1` on recession, stereo pan `< 0` left vs `> 0` right, wall/tunnel reflection & gantry trigger, crowd swell, `null`/`NaN` safety.
     - `silenceRace()`, `stop()`, and clean re-`init()`.
