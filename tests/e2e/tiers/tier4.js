'use strict';

const fs = require('fs');
const path = require('path');
const { assert, assertEqual } = require('../lib/assert');
const glb = require('../lib/glb');
const { sleep } = require('../lib/cdp');
const {
  PERMANENT_TRACKS,
  STREET_TRACKS,
  TRACK_INDEX,
  trackGlbPath,
  glbPath,
  runGit,
  startCleanSession,
  inspectMfdHud
} = require('../lib/helpers');

const FENCE_NODE_RE = /^(FIA_CatchFence_Posts|FenceCable_|FenceMesh_)/i;

function buildTier4Tests() {
  const tests = [];
  const add = (id, features, name, fn) => tests.push({ id, tier: 4, feature: features[0], features, name, fn });

  add('T4-01', ['F1', 'F3', 'F4', 'F5', 'F6', 'F10', 'F12'],
    'Permanent Circuit Full Race Flow (Sepang PC)', async (ctx) => {
      const page = await ctx.browser.newPage();
      try {
        await page.openApp(`${ctx.server.url}/?mode=pc`, { width: 1280, height: 720, audioProbe: true });
        const st = await page.launchQuickRace({
          trackIdx: TRACK_INDEX.sepang,
          teamIdx: 0,
          laps: 3,
          sess: 'race',
          ea: 'off',
          waitGreen: true
        });
        assertEqual(st.state, 'race', 'Race did not reach green lights');

        // Verify 0 catch-fence meshes & clean tarmac
        const trackCheck = await page.eval(`(() => {
          const fences = [];
          let maxStep = 0, foundRoad = false;
          G.root.traverse(o => {
            if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) fences.push(o.name);
            const cnt = o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.count : 0;
            if (!foundRoad && o.isMesh && o.material && o.material.map === TX.a && o.geometry && o.geometry.attributes.color && cnt >= G.T.N * 2) {
              foundRoad = true;
              const c = o.geometry.attributes.color.array;
              const step = cnt === G.T.N * 4 ? 12 : 6;
              for (let k = 0; k < c.length - step - 2; k += step) {
                maxStep = Math.max(maxStep, Math.abs(c[k] - c[k + step]));
              }
            }
          });
          return { fences, maxStep, foundRoad, hasTyres: !!G.P.tyres };
        })()`);
        assertEqual(trackCheck.fences.length, 0, `Sepang visible fences: ${trackCheck.fences.join(',')}`);
        assert(trackCheck.foundRoad, 'Sepang road tarmac mesh not found');
        assert(trackCheck.maxStep < 0.015, `Sepang tarmac 300u banding step=${trackCheck.maxStep}`);

        // Drive fast stint with KeyW + Space (ERS), then brake heavily
        await page.dispatchKey('KeyW', true);
        await page.dispatchKey('Space', true);
        await sleep(900);
        await page.dispatchKey('Space', false);
        await page.dispatchKey('KeyW', false);
        await page.dispatchKey('KeyS', true);
        await sleep(450);
        await page.dispatchKey('KeyS', false);

        const stint = await page.eval(`(() => ({
          spd: G.P.spd,
          topV: G.P.topV,
          ers: G.P.ers,
          hasTyres: !!G.P.tyres,
          tyreTemp: G.P.tyres ? G.P.tyres[0].temp : null
        }))()`);
        assert(stint.topV > 60 && stint.ers < 100, `Race driving stint failed: ${JSON.stringify(stint)}`);
        assert(stint.hasTyres, 'P.tyres missing');

        const hud = await inspectMfdHud(page);
        assert(hud.ok && hud.hasSpeed && hud.hasGear && hud.hasRpm && hud.hasBatteryPct && hud.hasWearPct && hud.hasSchematic && hud.hasTyreTemps && hud.hasMinimap,
          `Sepang PC MFD HUD incomplete: ${JSON.stringify({ s: hud.hasSpeed, g: hud.hasGear, r: hud.hasRpm, b: hud.hasBatteryPct, w: hud.hasWearPct, sc: hud.hasSchematic, t: hud.hasTyreTemps, mm: hud.hasMinimap })}`);
        assertEqual(hud.overflows.length, 0, `Sepang PC HUD overflow: ${JSON.stringify(hud.overflows)}`);
        assertEqual(hud.overlaps.length, 0, `Sepang PC HUD overlaps: ${JSON.stringify(hud.overlaps)}`);
        assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
        assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
      } finally {
        await page.close();
      }
    });

  add('T4-02', ['F2', 'F4', 'F7', 'F8', 'F11', 'F12'],
    'Street Circuit Tight Wall & Collision Recovery (Monaco PC)', async (ctx) => {
      const page = await ctx.browser.newPage();
      try {
        await page.openApp(`${ctx.server.url}/?mode=pc`, { width: 1280, height: 720, audioProbe: true });
        await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'race', skipLights: true });

        const res = await page.eval(`(() => {
          let fences = 0;
          G.root.traverse(o => { if (o.isMesh && /^(FIA_CatchFence_Posts|FenceMesh_)/i.test(o.name || '') && o.visible) fences++; });
          const P = G.P, T = G.T;
          const initSun = G.sun.intensity;
          if (T.tun) {
            const ti = (T.tun[0] + 10) % T.N, tp = T.at(ti, 0);
            P.idx = ti; P.x = tp.x; P.y = tp.z;
            for (let k = 0; k < 25; k++) G.frame(1 / 60, 1);
          }
          const tunSun = G.sun.intensity;
          // Angled wall collision
          const idx = 10, bw = T.bwAt(idx, 1), p = T.at(idx, bw + 3);
          P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
          const nx = -T.ty[idx], ny = T.tx[idx];
          P.vx = Math.cos(P.a) * 230 + nx * 150; P.vy = Math.sin(P.a) * 230 + ny * 150; P.spd = 275;
          const ev0 = window.__APEX_AUDIO_PROBE__.seq;
          let maxSpin = 0;
          for (let k = 0; k < 20; k++) {
            G.update(1 / 60);
            if (P.spinVel != null) maxSpin = Math.max(maxSpin, Math.abs(P.spinVel));
          }
          for (let k = 0; k < 150; k++) G.update(1 / 60);
          G._hudT = 1; G.hud(0.1);
          const finite = [P.x, P.y, P.vx, P.vy, P.a].every(Number.isFinite);
          return {
            fences, initSun, tunSun, maxSpin,
            endSpin: P.spinVel,
            dmg: P.dmg,
            dmgParts: P.dmgParts,
            crashAudio: window.__APEX_AUDIO_PROBE__.since(ev0).some(e => e.kind === 'bufStart'),
            finite
          };
        })()`);
        assert(res.fences >= 2, `Monaco catch-fences missing (${res.fences})`);
        assert(res.tunSun < res.initSun * 0.7, 'Monaco tunnel did not darken lighting');
        assert(res.dmgParts && typeof res.maxSpin === 'number', 'Missing dmgParts or spinVel');
        assert(res.dmg > 0.1 && res.crashAudio && res.finite, `Monaco collision recovery failed: ${JSON.stringify(res)}`);
        const hud = await inspectMfdHud(page);
        assert(hud.hasSchematic, 'MFD schematic missing on Monaco');
      } finally {
        await page.close();
      }
    });

  add('T4-03', ['F1', 'F7', 'F8', 'F9', 'F12'],
    'AI Damage -> Pit Entry -> Repair -> Exit Loop (Monza PC)', async (ctx) => {
      const page = await ctx.getSharedPcPage();
      await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', skipLights: true });
      const res = await page.eval(`(() => {
        const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
        if (!ai.dmgParts || !ai.tyres) return { ok: false, reason: 'AI dmgParts/tyres missing' };
        const idx = (N - T.pe - 15) % N, p = T.at(idx, 0);
        Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx])*165, vy: Math.sin(T.h[idx])*165, spd: 165, dmg: 0.75 });
        ai.dmgParts.frontWing = 0.75; ai.dmgParts.wheels[0] = 1; ai.tyres[0].attached = false;
        if (ai.o.wheels && ai.o.wheels[0]) ai.o.wheels[0].visible = false;
        const stages = new Set();
        for (let k = 0; k < 2000; k++) {
          G.update(1 / 60);
          stages.add(ai.pitS);
          if (ai.pits >= 1 && ai.pitS === 0 && ai.spd > 150) break;
        }
        return {
          ok: true,
          stages: [...stages],
          pits: ai.pits, pitS: ai.pitS, dmg: ai.dmg,
          dmgParts: ai.dmgParts,
          wheelsVis: ai.o.wheels ? ai.o.wheels.map(w => w.visible) : [],
          attached: ai.tyres.map(t => t.attached),
          spd: ai.spd
        };
      })()`);
      assert(res.ok, res.reason);
      for (const s of [1, 2, 3, 4, 0]) {
        assert(res.stages.includes(s), `AI pit state machine missed stage ${s}: stages=${res.stages}`);
      }
      assert(res.pits >= 1 && res.dmg === 0 && res.dmgParts.frontWing === 0 && res.wheelsVis.every(Boolean) && res.attached.every(Boolean) && res.spd > 140,
        `AI pit repair & exit incomplete: ${JSON.stringify(res)}`);
    });

  add('T4-04', ['F2', 'F4', 'F6', 'F10', 'F12'],
    'Mobile Landscape Race & MFD Telemetry Session (Marina Mobile)', async (ctx) => {
      const page = await ctx.browser.newPage();
      try {
        await page.openApp(`${ctx.server.url}/mobile.html`, {
          width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true
        });
        await page.launchQuickRace({
          trackIdx: TRACK_INDEX.marina,
          sess: 'practice',
          ea: 'off',
          waitGreen: false
        });
        await page.pointerHold('#tG', 700);
        await page.pointerHold('#tE', 300);
        const st = await page.eval(`(() => ({
          spd: G.P.spd,
          ers: G.P.ers,
          hasTyres: !!G.P.tyres,
          fences: (() => { let n = 0; G.root.traverse(o => { if (o.isMesh && /WallCap|Guardrail/i.test(o.name || '') && o.visible) n++; }); return n; })()
        }))()`);
        assert(st.spd > 40, `Mobile #tG touch throttle failed (spd=${st.spd})`);
        assert(st.fences > 0, 'Marina street walls missing on mobile');
        const hud = await inspectMfdHud(page);
        assert(hud.ok && hud.hasSpeed && hud.hasGear && hud.hasBatteryPct && hud.hasWearPct && hud.hasSchematic && hud.hasTyreTemps && hud.hasMinimap,
          `Mobile MFD missing telemetry: ${JSON.stringify({ s: hud.hasSpeed, g: hud.hasGear, b: hud.hasBatteryPct, w: hud.hasWearPct, sc: hud.hasSchematic, t: hud.hasTyreTemps, mm: hud.hasMinimap })}`);
        assertEqual(hud.overflows.length, 0, `Mobile HUD overflow: ${JSON.stringify(hud.overflows)}`);
        assertEqual(hud.overlaps.length, 0, `Mobile HUD overlaps: ${JSON.stringify(hud.overlaps)}`);
        assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
      } finally {
        await page.close();
      }
    });

  add('T4-05', ['F3', 'F4', 'F5', 'F10', 'F11', 'F12'],
    'High-Speed DRS/ERS/Boost + Heavy Braking + Tyre Thermal Cycle (Silverstone PC)', async (ctx) => {
      const page = await ctx.browser.newPage();
      try {
        await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
        await startCleanSession(page, { trackIdx: TRACK_INDEX.silver, sess: 'race', ea: 'off', skipLights: true });
        const res = await page.eval(`(() => {
          const P = G.P, T = G.T;
          if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
          const firePool = G.fire || G.flames || G.backfire;
          if (!firePool) return { ok: false, reason: 'Fire/flame pool missing' };
          const initTemp = P.tyres[0].temp;
          let maxSpd = 0, maxBrakeTemp = 0, sawGlow = false, sawSmoke = false, sawWing = false;
          for (let cyc = 0; cyc < 4; cyc++) {
            const idx = (T.dz[0][0] + 4) % T.N, p = T.at(idx, 0);
            P.lap = 1; P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
            P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260; P.ers = 100;
            G.keys.up = true; G.keys.ers = true; G.keys.down = false;
            for (let k = 0; k < 60; k++) {
              G.update(1 / 60); G.frame(1 / 60, 1);
              maxSpd = Math.max(maxSpd, P.spd);
              if (P.o.fwFlaps && P.o.fwFlaps.some(f => Math.abs(f.rotation.z) > 0.04)) sawWing = true;
            }
            G.keys.up = false; G.keys.ers = false; G.keys.down = true;
            for (let k = 0; k < 55; k++) {
              G.update(1 / 60); G.frame(1 / 60, 1);
              maxBrakeTemp = Math.max(maxBrakeTemp, ...P.tyres.map(t => t.brakeTemp));
              if (P.o.bd[0] && P.o.bd[0].color.getHex() !== 0x221008) sawGlow = true;
              for (let s = 0; s < G.smoke.t.length; s++) if (G.smoke.t[s] > 0) { sawSmoke = true; break; }
            }
            G.keys.down = false;
          }
          G._hudT = 1; G.hud(0.1);
          return {
            ok: true, maxSpd, initTemp, endTemp: P.tyres[0].temp, maxBrakeTemp,
            sawGlow, sawSmoke, sawWing,
            audioEvs: window.__APEX_AUDIO_PROBE__.events.length
          };
        })()`);
        assert(res.ok, res.reason);
        assert(res.sawWing && res.sawGlow && res.sawSmoke && res.maxBrakeTemp > 300 && res.endTemp > res.initTemp + 5,
          `Silverstone thermal/aero/VFX cycle incomplete: ${JSON.stringify(res)}`);
        const hud = await inspectMfdHud(page);
        assert(hud.hasTyreTemps && hud.hasBatteryPct, 'Silverstone MFD missing live tyre temps / battery %');
      } finally {
        await page.close();
      }
    });

  add('T4-06', ['F3', 'F5', 'F7', 'F8', 'F11', 'F12'],
    'Multi-Car Collision Spinout + Wheel Loss Limp-Back & DNF Threshold (Spa PC)', async (ctx) => {
      const page = await ctx.browser.newPage();
      try {
        await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
        await startCleanSession(page, { trackIdx: TRACK_INDEX.spa, sess: 'race', skipLights: true });
        const res = await page.eval(`(() => {
          const P = G.P, T = G.T;
          if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'dmgParts/tyres missing' };
          const a1 = G.cars[1], a2 = G.cars[2];
          P.vx = Math.cos(P.a) * 280; P.vy = Math.sin(P.a) * 280; P.spd = 280;
          const rx = -Math.sin(P.a), ry = Math.cos(P.a);
          a1.x = P.x + rx * 10; a1.y = P.y + ry * 10; a1.vx = P.vx - rx * 170; a1.vy = P.vy - ry * 170;
          a2.x = P.x - rx * 10; a2.y = P.y - ry * 10; a2.vx = P.vx + rx * 170; a2.vy = P.vy + ry * 170;
          let maxSpin = 0;
          for (let k = 0; k < 25; k++) {
            G.update(1 / 60);
            if (P.spinVel != null) maxSpin = Math.max(maxSpin, Math.abs(P.spinVel));
          }
          // Wheel loss limp + HUD schematic check
          P.dmgParts.wheels[0] = 1; P.tyres[0].attached = false; P.sync(G, 0.1);
          const wheel0Vis = P.o.wheels && P.o.wheels[0] ? P.o.wheels[0].visible : null;
          // Severe off-track DNF -> results
          const pOff = T.at(5, T.hw + 14);
          P.idx = 5; P.x = pOff.x; P.y = pOff.z; P.d = T.hw + 14;
          P.vx = 2; P.vy = 0; P.spd = 2; P.dmg = 0.96;
          for (let k = 0; k < 120; k++) G.update(1 / 60);
          return {
            ok: true, maxSpin, wheel0Vis,
            dnf: !!P.dnf, state: G.state,
            resDisp: getComputedStyle(document.getElementById('res')).display
          };
        })()`);
        assert(res.ok, res.reason);
        assert(typeof res.maxSpin === 'number' && res.maxSpin > 0.2, 'Pack collision did not trigger spinout');
        assertEqual(res.wheel0Vis, false, 'Wheel_FL not hidden on detachment');
        assertEqual(res.dnf, true, 'Player did not DNF at dmg=0.96');
        assertEqual(res.state, 'done2', 'DNF did not transition to results screen');
      } finally {
        await page.close();
      }
    });

  add('T4-07', ['F1', 'F2', 'F11', 'F12', 'F13'],
    'Full Release Hygiene & Cross-Entry Parity Verification (v1.5.0)', async (ctx) => {
      // 1. All 9 GLBs
      for (const id of PERMANENT_TRACKS) {
        const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
        assertEqual(glb.findNodes(p, FENCE_NODE_RE).length, 0, `${id}.glb retains fence nodes`);
      }
      for (const id of STREET_TRACKS) {
        const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
        assert(glb.findNodes(p, FENCE_NODE_RE).length > 0, `${id}.glb missing street fence nodes`);
      }
      const carGlb = glb.parseGlb(glbPath(ctx.rootDir, 'f1_car_v15.glb'));
      assert(glb.hasAnimationOrPivot(carGlb, /^FW_Flap/i).hasPivot, 'f1_car_v15.glb missing front wing flap pivots');

      // 2. Git local-only hygiene
      assertEqual(runGit(ctx.rootDir, ['rev-parse', '--short', 'HEAD']), '03a4f7c', 'HEAD shifted from baseline');
      assertEqual(runGit(ctx.rootDir, ['rev-parse', '--short', 'origin/main']), 'a05cb82', 'origin/main shifted');

      // 3. PC & Mobile parity check
      const pc = await ctx.getSharedPcPage();
      await startCleanSession(pc, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
      const pcHud = await inspectMfdHud(pc);
      const mob = await ctx.browser.newPage();
      try {
        await mob.openApp(`${ctx.server.url}/mobile.html`, { width: 667, height: 375, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        await startCleanSession(mob, { trackIdx: TRACK_INDEX.marina, sess: 'race', skipLights: true });
        const mobHud = await inspectMfdHud(mob);
        assert(pcHud.hasSchematic && mobHud.hasSchematic, 'Both PC & Mobile must render MFD car schematic');
        assertEqual(pcHud.overlaps.length, 0, 'PC HUD overlaps');
        assertEqual(mobHud.overlaps.length, 0, 'Mobile HUD overlaps');
      } finally {
        await mob.close();
      }
    });

  return tests;
}

module.exports = { buildTier4Tests };
