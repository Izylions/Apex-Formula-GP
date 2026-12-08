'use strict';

const fs = require('fs');
const path = require('path');
const { assert, assertEqual } = require('../lib/assert');
const { sleep } = require('../lib/cdp');
const {
  TRACK_INDEX,
  runGit,
  startCleanSession,
  inspectMfdHud
} = require('../lib/helpers');

function buildTier3Tests() {
  const tests = [];
  const add = (id, features, name, fn) => tests.push({ id, tier: 3, feature: features[0], features, name, fn });

  add('T3-01', ['F1', 'F6'], 'Permanent circuit + clean tarmac (Sepang PC)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const fences = [];
      let roadMaxStep = 0, whiteLines = 0, foundRoad = false;
      G.root.traverse(o => {
        if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) fences.push(o.name);
        if (o.isMesh && o.geometry && o.geometry.attributes.color) {
          const c = o.geometry.attributes.color.array;
          const cnt = o.geometry.attributes.position ? o.geometry.attributes.position.count : 0;
          if (!foundRoad && o.material && o.material.map === TX.a && cnt >= G.T.N * 2) {
            foundRoad = true;
            const step = cnt === G.T.N * 4 ? 12 : 6;
            for (let k = 0; k < c.length - step - 2; k += step) {
              roadMaxStep = Math.max(roadMaxStep, Math.abs(c[k] - c[k + step]), Math.abs(c[k + 1] - c[k + step + 1]), Math.abs(c[k + 2] - c[k + step + 2]));
            }
          }
          if (c[0] > 0.85 && c[1] > 0.85 && c[2] > 0.85) whiteLines++;
        }
      });
      return { fences, roadMaxStep, whiteLines, foundRoad };
    })()`);
    assertEqual(res.fences.length, 0, `Sepang catch-fences visible: ${res.fences.join(',')}`);
    assert(res.foundRoad, 'Sepang road tarmac mesh not found');
    assert(res.roadMaxStep < 0.015, `Sepang tarmac shows 300u grid banding step=${res.roadMaxStep}`);
    assert(res.whiteLines >= 2, 'White boundary lines missing');
  });

  add('T3-02', ['F2', 'F12'], 'Street circuit + mobile MFD HUD (Monaco Mobile)', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T;
      let walls = 0;
      G.root.traverse(o => { if (o.isMesh && /WallCap|Guardrail/i.test(o.name || '') && o.visible) walls++; });
      const initSun = G.sun.intensity;
      if (T.tun) {
        const ti = (T.tun[0] + 10) % T.N, tp = T.at(ti, 0);
        P.idx = ti; P.x = tp.x; P.y = tp.z;
        for (let k = 0; k < 25; k++) G.frame(1 / 60, 1);
      }
      return { walls, initSun, tunSun: G.sun.intensity };
    })()`);
    assert(res.walls > 0, 'Monaco street walls missing on mobile');
    assert(res.tunSun < res.initSun * 0.7, `Monaco tunnel did not darken lighting: ${res.initSun} -> ${res.tunSun}`);
    const hud = await inspectMfdHud(page);
    assert(hud.ok && hud.hasSpeed && hud.hasSchematic && hud.hasTyreTemps && hud.hasMinimap,
      `Mobile MFD missing telemetry on Monaco: ${JSON.stringify({ s: hud.hasSpeed, sc: hud.hasSchematic, t: hud.hasTyreTemps, mm: hud.hasMinimap })}`);
    assertEqual(hud.overlaps.length, 0, `Mobile MFD overlaps on Monaco: ${JSON.stringify(hud.overlaps)}`);
  });

  add('T3-03', ['F3', 'F4'], 'Articulated GLB + DRS/ERS/Boost wing animation (Monza)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0], idx = (dz[0] + 5) % T.N, leadIdx = (idx + 3) % T.N;
      const p0 = T.at(idx, 0), p1 = T.at(leadIdx, 0);
      P.lap = 1; P.idx = idx; P.x = p0.x; P.y = p0.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 320; P.vy = Math.sin(P.a) * 320; P.spd = 320; P.ers = 100;
      const lead = G.cars.find(c => !c.isP);
      lead.lap = 1; lead.idx = leadIdx; lead.x = p1.x; lead.y = p1.z; lead.a = T.h[leadIdx];
      lead.vx = Math.cos(lead.a) * 310; lead.vy = Math.sin(lead.a) * 310; lead.spd = 310;
      const fwBox0 = new THREE.Box3().setFromObject(P.o.fw);
      G.keys.up = true; G.keys.ers = true;
      for (let k = 0; k < 40; k++) { G.update(1 / 60); G.frame(1 / 60, 1); }
      G.keys.up = false; G.keys.ers = false;
      P.o.g.updateMatrixWorld(true);
      const flaps = P.o.fwFlaps || [];
      const insideZ = flaps.length >= 2 && flaps.every(f => {
        const b = new THREE.Box3().setFromObject(f);
        return b.min.z >= fwBox0.min.z - 1 && b.max.z <= fwBox0.max.z + 1;
      });
      return {
        drs: P.drs, ersOn: P.ersOn,
        flapRot: P.o.flap ? P.o.flap.rotation.z : 0,
        fwDelta: flaps.length ? Math.max(...flaps.map(f => Math.abs(f.rotation.z))) : 0,
        insideZ
      };
    })()`);
    assert(res.drs && res.ersOn, `DRS/ERS failed to activate: ${JSON.stringify(res)}`);
    assert(Math.abs(res.flapRot) > 0.35 && res.fwDelta > 0.04, `Wing flaps failed to open: ${JSON.stringify(res)}`);
    assert(res.insideZ, 'Front wing flaps detached outside endplates during animation');
  });

  add('T3-04', ['F4', 'F8'], 'Wing damage disables/degrades wing animation', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0], idx = (dz[0] + 5) % T.N, p0 = T.at(idx, 0);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      P.lap = 1; P.idx = idx; P.x = p0.x; P.y = p0.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 300; P.vy = Math.sin(P.a) * 300; P.spd = 300; P.ers = 100;
      P.dmg = 0.85; P.dmgParts.rearWing = 0.95; P.dmgParts.frontWing = 0.95;
      G.keys.up = true; G.keys.ers = true;
      for (let k = 0; k < 30; k++) G.update(1 / 60);
      G.keys.up = false; G.keys.ers = false;
      return { ok: true, drsOpen: P.drsOpen, rwVis: P.o.rw ? P.o.rw.visible : null, flapRot: P.o.flap ? P.o.flap.rotation.z : 0 };
    })()`);
    assert(res.ok, res.reason);
    assert(res.drsOpen < 0.2 || res.rwVis === false || Math.abs(res.flapRot) < 0.1,
      `Damaged wings still animated normally: ${JSON.stringify(res)}`);
  });

  add('T3-05', ['F7', 'F8', 'F5'], 'Collision spinout + structural damage + sparks/fire/smoke', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      G.sparks.t.fill(0); G.smoke.t.fill(0);
      const nx = -Math.sin(P.a), ny = Math.cos(P.a);
      P.vx = Math.cos(P.a) * 280; P.vy = Math.sin(P.a) * 280; P.spd = 280;
      ai.x = P.x + nx * 10 + Math.cos(P.a) * 6; ai.y = P.y + ny * 10 + Math.sin(P.a) * 6;
      ai.vx = Math.cos(P.a) * 280 - nx * 180; ai.vy = Math.sin(P.a) * 280 - ny * 180;
      for (let k = 0; k < 20; k++) G.update(1 / 60);
      let sparks = 0, smoke = 0;
      for (let i = 0; i < G.sparks.t.length; i++) if (G.sparks.t[i] > 0) sparks++;
      for (let i = 0; i < G.smoke.t.length; i++) if (G.smoke.t[i] > 0) smoke++;
      return { ok: true, spinVel: P.spinVel, dmg: P.dmg, dmgParts: P.dmgParts, sparks, smoke };
    })()`);
    assert(res.ok, res.reason);
    assert(typeof res.spinVel === 'number' && Math.abs(res.spinVel) > 0.2, `No spinout induced: ${JSON.stringify(res)}`);
    assert(res.dmg > 0.1 && res.sparks >= 3, `Expected damage + sparks: ${JSON.stringify(res)}`);
  });

  add('T3-06', ['F8', 'F9'], 'AI structural damage + AI pit repair loop', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      if (!ai.dmgParts || !ai.tyres) return { ok: false, reason: 'AI dmgParts/tyres missing' };
      const idx = (N - T.pe - 14) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx])*160, vy: Math.sin(T.h[idx])*160, spd: 160, dmg: 0.7 });
      ai.dmgParts.frontWing = 0.7; ai.dmgParts.wheels[0] = 1; ai.tyres[0].attached = false;
      if (ai.o.wheels && ai.o.wheels[0]) ai.o.wheels[0].visible = false;
      for (let k = 0; k < 2000; k++) {
        G.update(1 / 60);
        if (ai.pits >= 1 && ai.pitS === 0 && ai.spd > 140) break;
      }
      return {
        ok: true,
        pits: ai.pits, pitS: ai.pitS, dmg: ai.dmg,
        fw: ai.dmgParts.frontWing, w0: ai.dmgParts.wheels[0],
        w0Vis: ai.o.wheels && ai.o.wheels[0] ? ai.o.wheels[0].visible : null,
        spd: ai.spd
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.pits >= 1 && res.pitS === 0 && res.dmg === 0 && res.fw === 0 && res.w0 === 0 && res.w0Vis === true,
      `AI pit repair loop failed: ${JSON.stringify(res)}`);
  });

  add('T3-07', ['F10', 'F12'], 'Tyre wear/temps + MFD HUD + cornering grip', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const cornerYaw = () => {
        P.a = 0; P.vx = 210; P.vy = 0; P.spd = 210;
        G.keys.up = true; G.keys.right = true;
        for (let k = 0; k < 25; k++) G.update(1 / 60);
        G.keys.up = false; G.keys.right = false;
        return Math.abs(angd(P.a, 0));
      };
      const freshYaw = cornerYaw();
      P.wear = 0.82; P.tyres.forEach(t => { t.wear = 0.82; t.temp = 128; t.coreTemp = 122; });
      const wornYaw = cornerYaw();
      G._hudT = 1; G.hud(0.1);
      return { ok: true, freshYaw, wornYaw };
    })()`);
    assert(res.ok, res.reason);
    assert(res.wornYaw < res.freshYaw * 0.9, `Worn/hot tyres did not degrade grip: ${JSON.stringify(res)}`);
    const hud = await inspectMfdHud(page);
    assert(hud.hasWearPct && hud.hasTyreTemps && (/82%/.test(hud.hudTextSample) || /128/.test(hud.hudTextSample)),
      `MFD HUD missing updated wear/temp readout: ${JSON.stringify({ w: hud.hasWearPct, t: hud.hasTyreTemps, txt: hud.hudTextSample })}`);
  });

  add('T3-08', ['F5', 'F10'], 'Heavy braking + brake glow/smoke + tyre/brake temps', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      G.smoke.t.fill(0);
      P.vx = Math.cos(P.a) * 330; P.vy = Math.sin(P.a) * 330; P.spd = 330;
      G.keys.down = true;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      G.keys.down = false;
      let smoke = 0;
      for (let i = 0; i < G.smoke.t.length; i++) if (G.smoke.t[i] > 0) smoke++;
      return {
        ok: true,
        smoke,
        bdHex: P.o.bd[0] ? P.o.bd[0].color.getHex() : 0x221008,
        maxBrakeTemp: Math.max(...P.tyres.map(t => t.brakeTemp))
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.smoke >= 1 && res.bdHex !== 0x221008, `Heavy braking missing smoke or brake glow: ${JSON.stringify(res)}`);
    assert(res.maxBrakeTemp > 400, `Brake temp did not exceed 400°C: ${res.maxBrakeTemp}`);
  });

  add('T3-09', ['F11', 'F7', 'F4'], 'Audio overhaul + collision + gear shifts + passing cars', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', skipLights: true });
      const res = await page.eval(`(() => {
        const P = G.P, ai = G.cars.find(c => !c.isP), sfx = G.sfx, probe = window.__APEX_AUDIO_PROBE__;
        if (typeof sfx.updatePassing !== 'function') return { ok: false, reason: 'sfx.updatePassing missing' };
        const ev0 = probe.seq;
        sfx.shift(true); sfx.shift(false); sfx.crash(0.8, 0.7);
        P.ers = 100; G.keys.ers = true; G.keys.up = true; G.update(1/60); G.keys.ers = false; G.keys.up = false;
        ai.x = P.x - Math.cos(P.a) * 20; ai.y = P.y - Math.sin(P.a) * 20;
        ai.vx = Math.cos(P.a) * 320; ai.vy = Math.sin(P.a) * 320; ai.spd = 320;
        sfx.updatePassing(P, G.cars, G.T, 1/60);
        return { ok: true, evDelta: probe.since(ev0).length, panners: probe.nodes.stereoPanner + probe.nodes.panner };
      })()`);
      assert(res.ok, res.reason);
      assert(res.evDelta > 0 && res.panners > 0, `Audio events/panners missing: ${JSON.stringify(res)}`);
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      await page.close();
    }
  });

  add('T3-10', ['F6', 'F2'], 'Clean tarmac + wet/night lighting + street catch-fence', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    for (const id of ['marina', 'jeddah']) {
      await startCleanSession(page, { trackIdx: TRACK_INDEX[id], sess: 'practice' });
      const res = await page.eval(`(() => {
        let fences = 0, roadStep = 0, foundRoad = false;
        G.root.traverse(o => {
          if (o.isMesh && /^(FIA_CatchFence_Posts|FenceMesh_)/i.test(o.name || '') && o.visible) fences++;
          const cnt = o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.count : 0;
          if (!foundRoad && o.isMesh && o.material && o.material.map === TX.a && o.geometry && o.geometry.attributes.color && cnt >= G.T.N * 2) {
            foundRoad = true;
            const c = o.geometry.attributes.color.array;
            const step = cnt === G.T.N * 4 ? 12 : 6;
            for (let k = 0; k < c.length - step - 2; k += step) {
              roadStep = Math.max(roadStep, Math.abs(c[k] - c[k + step]));
            }
          }
        });
        return { fences, roadStep, foundRoad };
      })()`);
      assert(res.fences >= 2, `${id} missing retained catch-fences`);
      assert(res.foundRoad, `${id} road tarmac mesh not found`);
      assert(res.roadStep < 0.015, `${id} night tarmac still shows 240u checker stripes (step=${res.roadStep})`);
    }
  });

  add('T3-11', ['F3', 'F8', 'F12'], 'Car GLB wheel detachment + physics limp + HUD schematic', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'dmgParts/tyres missing' };
      P.dmgParts.wheels[1] = 1; P.tyres[1].attached = false; P.dmg = 0.5;
      G.keys.up = true;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      G.keys.up = false;
      P.sync(G, 0.1); G._hudT = 1; G.hud(0.1);
      return { ok: true, wheel1Vis: P.o.wheels && P.o.wheels[1] ? P.o.wheels[1].visible : null };
    })()`);
    assert(res.ok, res.reason);
    assertEqual(res.wheel1Vis, false, 'Detached Wheel_FR still visible');
    const hud = await inspectMfdHud(page);
    assert(hud.hasSchematic, 'MFD car schematic missing for wheel-loss status');
  });

  add('T3-12', ['F9', 'F5', 'F12'], 'AI pit repair + wheel-gun/flash VFX + HUD tower PIT badge', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      const idx = (N - T.pe - 14) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx])*160, vy: Math.sin(T.h[idx])*160, spd: 160, dmg: 0.65 });
      let sawPitBadge = false, sawSparks = false;
      for (let k = 0; k < 900; k++) {
        G.update(1 / 60); G.tw = 1; G._hudT = 1; G.hud(0.1);
        if (ai.pitS === 3) {
          const rows = [...document.querySelectorAll('#tower .tr')];
          if (rows.some(r => r.children[4] && r.children[4].textContent === 'PIT')) sawPitBadge = true;
          for (let s = 0; s < G.sparks.t.length; s++) if (G.sparks.t[s] > 0) { sawSparks = true; break; }
          if (sawPitBadge && sawSparks) break;
        }
      }
      return { sawPitBadge, sawSparks };
    })()`);
    assert(res.sawPitBadge && res.sawSparks, `AI pit service missing PIT badge or wheel-gun sparks: ${JSON.stringify(res)}`);
  });

  add('T3-13', ['F4', 'F5', 'F12'], 'ERS boost + backfire/exhaust VFX + battery % HUD', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'off', skipLights: true });
    await page.eval(`(() => {
      const P = G.P; P.ers = 100; P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260; P.spd = 260;
      G.ersP.t.fill(0);
    })()`);
    await page.dispatchKey('Space', true);
    await page.dispatchKey('KeyW', true);
    await page.stepSim(0.4);
    await page.dispatchKey('Space', false);
    await page.dispatchKey('KeyW', false);
    const res = await page.eval(`(() => {
      let ersAct = 0;
      for (let i = 0; i < G.ersP.t.length; i++) if (G.ersP.t[i] > 0) ersAct++;
      return { ers: G.P.ers, ersAct, hasFire: !!(G.fire || G.flames || G.backfire) };
    })()`);
    assert(res.ers < 100 && res.ersAct > 0, `ERS boost trail inactive: ${JSON.stringify(res)}`);
    assert(res.hasFire, 'Exhaust backfire fire pool missing');
    const hud = await inspectMfdHud(page);
    assert(hud.hasBatteryPct, 'MFD HUD missing live battery % readout');
  });

  add('T3-14', ['F2', 'F5', 'F11', 'F8'], 'Street wall scrape + sparks + crash audio + sidepod dent', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
      const res = await page.eval(`(() => {
        const P = G.P, T = G.T, idx = 10, bw = T.bwAt(idx, 1), p = T.at(idx, bw + 3);
        if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
        G.sparks.t.fill(0);
        const probe = window.__APEX_AUDIO_PROBE__, ev0 = probe.seq;
        P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
        const nx = -T.ty[idx], ny = T.tx[idx];
        P.vx = Math.cos(P.a) * 240 + nx * 130; P.vy = Math.sin(P.a) * 240 + ny * 130; P.spd = 270;
        for (let k = 0; k < 6; k++) G.update(1 / 60);
        let sparks = 0;
        for (let i = 0; i < G.sparks.t.length; i++) if (G.sparks.t[i] > 0) sparks++;
        return {
          ok: true, sparks,
          sidepodDmg: Math.max(P.dmgParts.sidepodL, P.dmgParts.sidepodR),
          crashAudio: probe.since(ev0).some(e => e.kind === 'bufStart')
        };
      })()`);
      assert(res.ok, res.reason);
      assert(res.sparks > 0 && res.sidepodDmg > 0 && res.crashAudio,
        `Monaco wall scrape missing sparks/sidepod dmg/crash audio: ${JSON.stringify(res)}`);
    } finally {
      await page.close();
    }
  });

  add('T3-15', ['F12', 'F13'], 'PC vs Mobile cross-entry telemetry & v1.5.0 hygiene parity', async (ctx) => {
    const pc = await ctx.getSharedPcPage();
    await startCleanSession(pc, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const pcHud = await inspectMfdHud(pc);
    const mob = await ctx.getSharedMobilePage();
    await startCleanSession(mob, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const mobHud = await inspectMfdHud(mob);
    assert(pcHud.hasSpeed && pcHud.hasGear && pcHud.hasBatteryPct && pcHud.hasWearPct && pcHud.hasSchematic && pcHud.hasTyreTemps,
      `PC MFD incomplete`);
    assert(mobHud.hasSpeed && mobHud.hasGear && mobHud.hasBatteryPct && mobHud.hasWearPct && mobHud.hasSchematic && mobHud.hasTyreTemps,
      `Mobile MFD incomplete`);
    const headShort = runGit(ctx.rootDir, ['rev-parse', '--short', 'HEAD']);
    assertEqual(headShort, '03a4f7c', 'HEAD shifted from baseline');
  });

  return tests;
}

module.exports = { buildTier3Tests };
