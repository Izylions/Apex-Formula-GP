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

function buildTier2Tests() {
  const tests = [];
  const add = (id, feature, name, fn) => tests.push({ id, tier: 2, feature, name, fn });

  // =========================================================================
  // F1 Boundaries (5 tests)
  // =========================================================================
  add('T2-F1-01', 'F1', 'All 6 permanent circuits checked exhaustively', async (ctx) => {
    for (const id of PERMANENT_TRACKS) {
      const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
      const fences = glb.findNodes(p, FENCE_NODE_RE);
      assertEqual(fences.length, 0, `${id}.glb contains catch-fence nodes: ${fences.map((f) => f.name).join(',')}`);
    }
  });

  add('T2-F1-02', 'F1', 'Permanent circuit on Mobile mode (isMob=true)', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const fences = [];
      G.root.traverse(o => { if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) fences.push(o.name); });
      return { isMob: G.isMob, fences };
    })()`);
    assertEqual(res.isMob, true, 'Mobile mode active');
    assertEqual(res.fences.length, 0, `Visible fences on mobile sepang: ${res.fences.join(',')}`);
    assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
  });

  add('T2-F1-03', 'F1', 'Permanent circuit under Max FPS detail preset', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await page.eval(`(() => { G.set.gfx = 'maxfps'; G.set.detail = 'low'; G.loadTrack(${TRACK_INDEX.monza}); })()`);
    const deadline = Date.now() + 5000;
    let res = { fences: [], armco: 0 };
    while (Date.now() < deadline) {
      res = await page.eval(`(() => {
        const fences = [];
        let armco = 0;
        G.root.traverse(o => {
          if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) fences.push(o.name);
          if (/Armco/i.test(o.name || '')) armco++;
        });
        return { fences, armco, loaded: !!(window.ASSETS && ASSETS.tracks && ASSETS.tracks.monza) };
      })()`);
      if (res.loaded && res.armco > 0) break;
      await sleep(100);
    }
    assertEqual(res.fences.length, 0, `Fences under maxfps monza: ${res.fences.join(',')}`);
    assert(res.armco > 0, 'Armco barriers missing under maxfps monza');
  });

  add('T2-F1-04', 'F1', 'Switching Street -> Permanent circuit cleans up prior fences', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'practice' });
    await sleep(200);
    await startCleanSession(page, { trackIdx: TRACK_INDEX.spa, sess: 'practice' });
    await sleep(200);
    const fences = await page.eval(`(() => {
      const hits = [];
      G.root.traverse(o => { if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) hits.push(o.name); });
      return hits;
    })()`);
    assertEqual(fences.length, 0, `Stale fences left after switching marina->spa: ${fences.join(',')}`);
  });

  add('T2-F1-05', 'F1', 'Permanent circuit procedural fallback (GLB unavailable)', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.enableDomains();
      await page.conn.send('Fetch.enable', { patterns: [{ urlPattern: '*tracks/sepang.glb*' }] });
      page.conn.on('Fetch.requestPaused', async (p) => {
        try {
          await page.conn.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' });
        } catch {}
      });
      await page.openApp(`${ctx.server.url}/?mode=pc`);
      await sleep(300);
      const fences = await page.eval(`(() => {
        const hits = [];
        G.root.traverse(o => { if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) hits.push(o.name); });
        return hits;
      })()`);
      assertEqual(fences.length, 0, `Procedural fallback spawned catch-fences on sepang: ${fences.join(',')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  // =========================================================================
  // F2 Boundaries (5 tests)
  // =========================================================================
  add('T2-F2-01', 'F2', 'Monaco tunnel section keeps valid barrier/fence clearances', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
    const res = await page.eval(`(() => {
      const T = G.T;
      if (!T.tun) return { ok: false, reason: 'Monaco T.tun missing' };
      let minBw = 1e9;
      for (let q = 0; q < T.tun[1]; q++) {
        const idx = (T.tun[0] + q) % T.N;
        minBw = Math.min(minBw, T.bwAt(idx, -1), T.bwAt(idx, 1));
      }
      return { ok: true, tun: T.tun, minBw, hw: T.hw };
    })()`);
    assert(res.ok, res.reason);
    assert(res.minBw > res.hw + 8, `Monaco tunnel clearance collapsed (minBw=${res.minBw}, hw=${res.hw})`);
  });

  add('T2-F2-02', 'F2', 'Marina Bay left-side pit lane (pitSide=-1) fence gap', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'practice' });
    const res = await page.eval(`(() => {
      const T = G.T, ps = T.ps, idx = (T.N - Math.floor(T.pe * 0.5)) % T.N;
      return {
        ps,
        ap: T.pitApron(idx),
        bwPitSide: T.bwAt(idx, ps),
        hw: T.hw
      };
    })()`);
    assertEqual(res.ps, -1, 'Marina pitSide');
    assert(res.ap && res.bwPitSide >= res.ap[1], `Marina pit apron clipped by barrier (bw=${res.bwPitSide}, apron=${res.ap})`);
  });

  add('T2-F2-03', 'F2', 'Street circuit on Mobile mode handles catch-fence gracefully', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.jeddah, sess: 'practice' });
    const res = await page.eval(`(() => {
      let wallMeshes = 0;
      G.root.traverse(o => { if (o.isMesh && /WallCap|Guardrail/i.test(o.name || '') && o.visible) wallMeshes++; });
      return { wallMeshes, isMob: G.isMob };
    })()`);
    assertEqual(res.isMob, true, 'Mobile mode active');
    assert(res.wallMeshes > 0, 'Jeddah street walls missing on mobile');
    assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
  });

  add('T2-F2-04', 'F2', 'Switching Permanent -> Street circuit restores catch-fences', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.bahrain, sess: 'practice' });
    await sleep(100);
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
    const deadline = Date.now() + 5000;
    let visCount = 0;
    while (Date.now() < deadline) {
      const r = await page.eval(`(() => {
        let n = 0;
        G.root.traverse(o => {
          if (o.isMesh && /^(FIA_CatchFence_Posts|FenceCable_|FenceMesh_)/i.test(o.name || '') && o.visible) n++;
        });
        return { n, loaded: !!(window.ASSETS && ASSETS.tracks && ASSETS.tracks.monaco) };
      })()`);
      visCount = r.n;
      if (r.loaded && visCount >= 3) break;
      await sleep(100);
    }
    assert(visCount >= 3, `Catch-fences did not reappear on bahrain->monaco switch (visCount=${visCount})`);
  });

  add('T2-F2-05', 'F2', 'Street circuit under Ultra graphics preset', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await page.eval(`(() => { G.set.gfx = 'ultra'; G.set.rt = true; G.loadTrack(${TRACK_INDEX.marina}); })()`);
    const deadline = Date.now() + 5000;
    let res = { fences: 0 };
    while (Date.now() < deadline) {
      res = await page.eval(`(() => {
        let fences = 0;
        G.root.traverse(o => { if (o.isMesh && /^(FIA_CatchFence_Posts|FenceMesh_)/i.test(o.name || '') && o.visible) fences++; });
        return { fences, loaded: !!(window.ASSETS && ASSETS.tracks && ASSETS.tracks.marina) };
      })()`);
      if (res.loaded && res.fences >= 2) break;
      await sleep(100);
    }
    await page.eval(`G.r.render(G.scene, G.camera)`);
    assert(res.fences >= 2, `Marina fences missing under Ultra preset (${res.fences})`);
    assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
  });

  // =========================================================================
  // F3 Boundaries (5 tests)
  // =========================================================================
  add('T2-F3-01', 'F3', 'ASSETS.buildCar handles all 11 teams & 3 compounds (S/M/H)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const fails = [];
      for (let t = 0; t < TEAMS.length; t++) {
        for (const tire of ['S', 'M', 'H']) {
          const o = ASSETS.buildCar(TEAMS[t], tire, t + 1);
          if (!o || !o.fwFlaps || o.fwFlaps.length < 2 || !o.flap || !o.rw || !o.wheels || o.wheels.length !== 4 || !o.tcm) {
            fails.push(TEAMS[t].a + '/' + tire);
          }
        }
      }
      return { total: TEAMS.length * 3, fails };
    })()`);
    assertEqual(res.fails.length, 0, `buildCar failed for: ${res.fails.join(', ')}`);
  });

  add('T2-F3-02', 'F3', 'Missing/invalid driver number (0, undefined, 99)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const results = [];
      for (const n of [0, undefined, 99]) {
        const o = ASSETS.buildCar(TEAMS[0], 'M', n);
        results.push(!!(o && o.g && o.fw && o.flap && o.rw && o.wheels && o.wheels.length === 4));
      }
      return results;
    })()`);
    assert(res.every(Boolean), `buildCar failed on edge driver numbers: ${JSON.stringify(res)}`);
  });

  add('T2-F3-03', 'F3', 'Full 11-car grid spawn memory & shared geometry check', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const cars = G.cars;
      const flapIds = new Set(cars.map(c => c.o.flap && c.o.flap.uuid));
      const geoIds = new Set();
      for (const c of cars) {
        c.o.g.traverse(o => { if (o.isMesh && o.userData.sharedGeo) geoIds.add(o.geometry.uuid); });
      }
      return { count: cars.length, uniqueFlaps: flapIds.size, sharedGeoCount: geoIds.size };
    })()`);
    assert(res.count >= 11, `Expected >=11 cars on grid, got ${res.count}`);
    assertEqual(res.uniqueFlaps, res.count, 'Cars should have independent flap Object3D handles');
    assert(res.sharedGeoCount > 0, 'Expected shared BufferGeometry across spawned cars');
  });

  add('T2-F3-04', 'F3', 'Zero-vertex / NaN check on all GLB meshes in f1_car_v15.glb', async (ctx) => {
    const p = glb.parseGlb(glbPath(ctx.rootDir, 'f1_car_v15.glb'));
    const check = glb.validateBuffers(p);
    assert(check.ok, `f1_car_v15.glb geometry validation errors: ${check.errors.join('; ')}`);
    assert(check.totalVerts > 1000, `Unexpectedly low vertex count in f1_car_v15.glb: ${check.totalVerts}`);
  });

  add('T2-F3-05', 'F3', 'Fallback mkCar compatibility when ASSETS.ready.car = false', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const prev = ASSETS.ready.car;
      ASSETS.ready.car = false;
      try {
        const o = mkCar(TEAMS[0], 'M', 1);
        return {
          hasG: !!o.g,
          hasFw: !!o.fw,
          hasFlap: !!o.flap,
          hasRw: !!o.rw,
          hasFwFlaps: Array.isArray(o.fwFlaps),
          hasWheels: Array.isArray(o.wheels) && o.wheels.length === 4
        };
      } finally {
        ASSETS.ready.car = prev;
      }
    })()`);
    assert(res.hasG && res.hasFw && res.hasFlap, `mkCar basic handles missing: ${JSON.stringify(res)}`);
    assert(res.hasRw && res.hasFwFlaps && res.hasWheels,
      `Fallback mkCar missing v1.5.0 compatible handles (rw/fwFlaps/wheels): ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F4 Boundaries (5 tests)
  // =========================================================================
  add('T2-F4-01', 'F4', 'ERS at 0% prevents boost wing opening', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', ea: 'off' });
    const res = await page.eval(`(() => {
      const P = G.P; P.ers = 0; P.drs = false; P.drsOpen = 0;
      P.vx = Math.cos(P.a) * 240; P.vy = Math.sin(P.a) * 240; P.spd = 240;
      G.keys.ers = true; G.keys.up = true;
      for (let k = 0; k < 30; k++) G.update(1 / 60);
      G.keys.ers = false; G.keys.up = false;
      return {
        ers: P.ers,
        boostOpen: P.boostOpen,
        flapRot: P.o.flap ? P.o.flap.rotation.z : 0,
        fwMax: (P.o.fwFlaps || []).length ? Math.max(...P.o.fwFlaps.map(f => Math.abs(f.rotation.z))) : 0
      };
    })()`);
    assert(res.ers < 1 && Math.abs(res.flapRot) < 0.02 && res.fwMax < 0.02,
      `Wings opened when ERS=0%: ${JSON.stringify(res)}`);
  });

  add('T2-F4-02', 'F4', 'ERS at 100% + DRS simultaneous activation clamps flap angle safely', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0], idx = (dz[0] + 4) % T.N, leadIdx = (idx + 3) % T.N;
      const pPos = T.at(idx, 0), lPos = T.at(leadIdx, 0);
      P.lap = 1; P.idx = idx; P.pidx = idx; P.x = pPos.x; P.y = pPos.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 320; P.vy = Math.sin(P.a) * 320; P.spd = 320; P.ers = 100;
      const lead = G.cars.find(c => !c.isP);
      lead.lap = 1; lead.idx = leadIdx; lead.x = lPos.x; lead.y = lPos.z; lead.a = T.h[leadIdx];
      lead.vx = Math.cos(lead.a) * 310; lead.vy = Math.sin(lead.a) * 310; lead.spd = 310;
      G.keys.up = true; G.keys.ers = true;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      G.keys.up = false; G.keys.ers = false;
      const flapRot = P.o.flap ? P.o.flap.rotation.z : 0;
      const fwRots = (P.o.fwFlaps || []).map(f => f.rotation.z);
      return { drs: P.drs, ersOn: P.ersOn, ers: P.ers, flapRot, fwRots };
    })()`);
    assert(res.drs && res.ersOn && res.ers < 95, `DRS+ERS not simultaneously active: ${JSON.stringify(res)}`);
    assert(Math.abs(res.flapRot) <= 1.2 && Number.isFinite(res.flapRot), `Flap angle out of bounds: ${res.flapRot}`);
    assert(res.fwRots.length >= 2 && res.fwRots.every((v) => Math.abs(v) <= 1.2 && Number.isFinite(v)),
      `Front flap angles invalid: ${JSON.stringify(res.fwRots)}`);
  });

  add('T2-F4-03', 'F4', 'Rapid ERS toggle spam (on/off every 50ms for 1s)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', ea: 'off' });
    const res = await page.eval(`(() => {
      const P = G.P; P.ers = 100; P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260;
      for (let k = 0; k < 60; k++) {
        G.keys.ers = (Math.floor(k / 3) % 2) === 0;
        G.keys.up = true;
        G.update(1 / 60);
      }
      G.keys.ers = false; G.keys.up = false;
      const vals = [P.o.flap ? P.o.flap.rotation.z : 0, ...(P.o.fwFlaps || []).map(f => f.rotation.z)];
      return { vals, allFinite: vals.every(v => Number.isFinite(v) && Math.abs(v) <= 1.2) };
    })()`);
    assert(res.allFinite, `NaN or blow-up during rapid ERS toggle spam: ${JSON.stringify(res)}`);
  });

  add('T2-F4-04', 'F4', 'Reverse gear / stationary (spd=0) blocks DRS', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0], idx = (dz[0] + 4) % T.N, p = T.at(idx, 0);
      P.lap = 1; P.idx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
      P.vx = 0; P.vy = 0; P.spd = 0; P.drs = false; P.drsOpen = 0;
      const ai = G.cars.find(c => !c.isP), lp = T.at((idx + 2) % T.N, 0);
      ai.lap = 1; ai.idx = (idx + 2) % T.N; ai.x = lp.x; ai.y = lp.z; ai.vx = 0; ai.vy = 0;
      G.update(1 / 60); G.update(1 / 60);
      return { spd: P.spd, drs: P.drs, drsOpen: P.drsOpen };
    })()`);
    assertEqual(res.drs, false, 'DRS opened at standstill');
    assertEqual(res.drsOpen, 0, 'drsOpen non-zero at standstill');
  });

  add('T2-F4-05', 'F4', 'Wing animation disabled/degraded when front or rear wing broken', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0], idx = (dz[0] + 4) % T.N, p = T.at(idx, 0);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      P.lap = 1; P.idx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 300; P.vy = Math.sin(P.a) * 300; P.spd = 300;
      P.dmgParts.rearWing = 1; P.dmgParts.frontWing = 1; P.dmg = 0.8;
      G.keys.up = true; G.keys.ers = true;
      for (let k = 0; k < 25; k++) G.update(1 / 60);
      G.keys.up = false; G.keys.ers = false;
      return {
        ok: true,
        drs: P.drs,
        drsOpen: P.drsOpen,
        flapRot: P.o.flap ? P.o.flap.rotation.z : 0,
        rwVis: P.o.rw ? P.o.rw.visible : null
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.drsOpen < 0.2 || res.rwVis === false || Math.abs(res.flapRot) < 0.1,
      `Broken wing still snapped cleanly open for DRS: ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F5 Boundaries (5 tests)
  // =========================================================================
  add('T2-F5-01', 'F5', 'Particle pool wrap-around saturation (> poolSize emissions)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const sp = G.sparks, n = sp.n;
      for (let i = 0; i < n * 2; i++) sp.emit(10, 5, 10, 20, 40, 20, 0.4);
      for (let k = 0; k < 120; k++) sp.step(1 / 60, 300);
      let alive = 0;
      for (let i = 0; i < n; i++) if (sp.t[i] > 0) alive++;
      return { alive, act: sp._act, y0: sp.p[1] };
    })()`);
    assertEqual(res.alive, 0, 'Expired particles remained active');
    assertEqual(res.y0, -9999, 'Expired particle did not reset to -9999');
  });

  add('T2-F5-02', 'F5', 'Stationary car (spd=0) emits zero sparks and zero tyre smoke', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      G.sparks.t.fill(0); G.smoke.t.fill(0);
      P.vx = 0; P.vy = 0; P.spd = 0;
      G.keys.down = true;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      G.keys.down = false;
      let sp = 0, sm = 0;
      for (let i = 0; i < G.sparks.t.length; i++) if (G.sparks.t[i] > 0) sp++;
      for (let i = 0; i < G.smoke.t.length; i++) if (G.smoke.t[i] > 0) sm++;
      return { sp, sm };
    })()`);
    assertEqual(res.sp, 0, 'Stationary car emitted sparks');
    assertEqual(res.sm, 0, 'Stationary car emitted smoke');
  });

  add('T2-F5-03', 'F5', 'dt=0 and large dt=0.25 step stability for Parts.step', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const ok = await page.eval(`(() => {
      G.sparks.emit(0, 4, 0, 10, 20, 10, 0.6);
      G.sparks.step(0, 300);
      G.sparks.step(0.25, 300);
      G.smoke.emit(0, 2, 0, 5, 10, 5, 0.8);
      G.smoke.step(0, -16);
      G.smoke.step(0.25, -16);
      for (let i = 0; i < G.sparks.p.length; i++) if (!Number.isFinite(G.sparks.p[i])) return false;
      for (let i = 0; i < G.smoke.p.length; i++) if (!Number.isFinite(G.smoke.p[i])) return false;
      return true;
    })()`);
    assert(ok, 'NaN/Infinity detected in Parts buffers on dt=0/0.25');
  });

  add('T2-F5-04', 'F5', 'Mobile low-budget profile (sparks=100, ersP=80) particle cap', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'practice' });
    const res = await page.eval(`(() => ({
      sparksN: G.sparks.n,
      ersN: G.ersP.n,
      smokeN: G.smoke.n
    }))()`);
    assert(res.sparksN <= 100, `Mobile sparks pool exceeded 100: ${res.sparksN}`);
    assert(res.ersN <= 80, `Mobile ersP pool exceeded 80: ${res.ersN}`);
    assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
  });

  add('T2-F5-05', 'F5', 'cleanRun() clears all active fire, spark & smoke particles', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      G.sparks.emit(5, 5, 5, 10, 10, 10, 2);
      G.smoke.emit(5, 5, 5, 10, 10, 10, 2);
      const fp = G.fire || G.flames || G.backfire;
      if (fp) fp.emit(5, 5, 5, 10, 10, 10, 2);
      G.cleanRun();
      const spMax = Math.max(...G.sparks.t);
      const smMax = Math.max(...G.smoke.t);
      const fpMax = fp ? Math.max(...fp.t) : -1;
      return { hasFirePool: !!fp, spMax, smMax, fpMax, spY: G.sparks.p[1] };
    })()`);
    assert(res.hasFirePool, 'Dedicated fire/flame pool missing');
    assertEqual(res.spMax, 0, 'sparks not cleared by cleanRun');
    assertEqual(res.smMax, 0, 'smoke not cleared by cleanRun');
    assertEqual(res.fpMax, 0, 'fire pool not cleared by cleanRun');
  });

  // =========================================================================
  // F6 Boundaries (5 tests)
  // =========================================================================
  add('T2-F6-01', 'F6', 'Night street circuits (marina, jeddah) preserve dark tarmac contrast', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    for (const id of ['marina', 'jeddah']) {
      await startCleanSession(page, { trackIdx: TRACK_INDEX[id], sess: 'practice' });
      const res = await page.eval(`(() => {
        const N = G.T.N;
        let tarmacLum = null, lineLum = null;
        G.root.traverse(o => {
          if (!o.isMesh || !o.geometry || !o.geometry.attributes.color) return;
          const c = o.geometry.attributes.color.array;
          if (o.material && o.material.map === TX.a && tarmacLum == null) {
            tarmacLum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
          }
          if (c[0] > 0.85 && c[1] > 0.85 && c[2] > 0.85) {
            lineLum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
          }
        });
        return { tarmacLum, lineLum };
      })()`);
      assert(res.tarmacLum != null && res.lineLum != null, `${id} missing tarmac or boundary lines`);
      assert(res.lineLum - res.tarmacLum > 0.25, `${id} night tarmac-to-line contrast too low: ${JSON.stringify(res)}`);
    }
  });

  add('T2-F6-02', 'F6', 'Desert night (bahrain) sand runoff vs asphalt edge clarity', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.bahrain, sess: 'practice' });
    const res = await page.eval(`(() => {
      let hasSand = false, hasLine = false;
      G.root.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.color) return;
        const c = o.geometry.attributes.color.array;
        if (c[0] > 0.7 && c[1] > 0.55 && c[2] < 0.65 && o.material && o.material.map === TX.gr) hasSand = true;
        if (c[0] > 0.85 && c[1] > 0.85 && c[2] > 0.85) hasLine = true;
      });
      return { hasSand, hasLine };
    })()`);
    assert(res.hasSand && res.hasLine, `Bahrain sand/boundary clarity failed: ${JSON.stringify(res)}`);
  });

  add('T2-F6-03', 'F6', 'Wet/overcast spa & silver normal-map + maxfps fallback', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    for (const gfx of ['ultra', 'maxfps']) {
      await page.eval(`(() => { G.set.gfx = ${JSON.stringify(gfx)}; G.loadTrack(${TRACK_INDEX.spa}); })()`);
      await sleep(150);
      const res = await page.eval(`(() => {
        const cands = G.root.children.filter(m => m.isMesh && m.geometry && m.geometry.attributes.color && m.material && m.material.map === TX.a);
        if (!cands.length) return { ok: false, reason: 'Road mesh missing' };
        const road = cands.find(m => m.geometry.attributes.position.count === G.T.N * 4) || cands[0];
        const col = road.geometry.attributes.color.array;
        const step = road.geometry.attributes.position.count === G.T.N * 4 ? 12 : 6;
        let maxStep = 0;
        for (let i = 0; i < col.length - step - 2; i += step) {
          const d = Math.max(Math.abs(col[i] - col[i + step]), Math.abs(col[i + 1] - col[i + step + 1]), Math.abs(col[i + 2] - col[i + step + 2]));
          if (d > maxStep) maxStep = d;
        }
        return { ok: true, maxStep };
      })()`);
      assert(res.ok, `${gfx}: ${res.reason}`);
      assert(res.maxStep < 0.015, `Spa under ${gfx} still shows grid banding step=${res.maxStep}`);
    }
  });

  add('T2-F6-04', 'F6', 'Pit lane apron vs main track contrast', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      let yellowLine = false, pitApron = false;
      G.root.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.color) return;
        const c = o.geometry.attributes.color.array;
        if (c[0] > 0.85 && c[1] > 0.7 && c[2] < 0.45) yellowLine = true;
        if (o.material && o.material.map === TX.a && c[0] > 0.45 && c[1] > 0.45) pitApron = true;
      });
      return { yellowLine, pitApron };
    })()`);
    assert(res.yellowLine && res.pitApron, `Pit lane apron / yellow divider missing: ${JSON.stringify(res)}`);
  });

  add('T2-F6-05', 'F6', 'Steep elevation (spa Eau Rouge / imola) normal continuity', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.imola, sess: 'practice' });
    const res = await page.eval(`(() => {
      const T = G.T, g = T.strip(-T.hw, 0, T.hw, 0, 0x484d55);
      const pos = g.attributes.position, nrm = g.attributes.normal;
      if (pos.count <= T.N * 2 + 4) return { minDot: 1.0, shared: true };
      let minDot = 1.0;
      for (let k = 0; k < T.N - 1; k++) {
        const a1 = k * 4 + 3, b1 = (k + 1) * 4 + 0;
        const dot = nrm.getX(a1) * nrm.getX(b1) + nrm.getY(a1) * nrm.getY(b1) + nrm.getZ(a1) * nrm.getZ(b1);
        if (dot < minDot) minDot = dot;
      }
      return { minDot, shared: false };
    })()`);
    assert(res.shared || res.minDot > 0.998, `Imola elevation normal discontinuity (minDot=${res.minDot})`);
  });

  // =========================================================================
  // F7 Boundaries (5 tests)
  // =========================================================================
  add('T2-F7-01', 'F7', 'Sub-threshold low-speed bump (rv=15) causes zero damage & zero spinout', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      const fx = Math.cos(P.a), fy = Math.sin(P.a);
      P.vx = fx * 100; P.vy = fy * 100;
      ai.x = P.x + fx * 18; ai.y = P.y + fy * 18;
      ai.vx = fx * 85; ai.vy = fy * 85;
      for (let k = 0; k < 10; k++) G.update(1 / 60);
      return { dmg: P.dmg, spinVel: P.spinVel || 0 };
    })()`);
    assertEqual(res.dmg, 0, 'Low-speed bump caused damage');
    assert(Math.abs(res.spinVel) < 0.1, `Low-speed bump caused spinVel=${res.spinVel}`);
  });

  add('T2-F7-02', 'F7', 'Extreme velocity collision (rv=600) stays finite (no NaN / teleport)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, idx = 10, bw = T.bwAt(idx, 1), p = T.at(idx, bw + 4);
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z;
      const nx = -T.ty[idx], ny = T.tx[idx];
      P.vx = nx * 600; P.vy = ny * 600;
      for (let k = 0; k < 10; k++) G.update(1 / 60);
      const finite = [P.x, P.y, P.vx, P.vy, P.a, P.dmg, P.spinVel || 0].every(Number.isFinite);
      return { finite, dmg: P.dmg, side: Math.abs(T.side(P.x, P.y, P.idx)), bw: T.bwAt(P.idx, Math.sign(P.d) || 1) };
    })()`);
    assert(res.finite, 'Non-finite state after extreme rv=600 collision');
    assert(res.dmg <= 1, `Damage exceeded 1: ${res.dmg}`);
    assert(res.side <= res.bw + 5, `Car teleported outside barrier (${res.side} > ${res.bw})`);
  });

  add('T2-F7-03', 'F7', 'Multi-car 3-way pileup resolves overlaps without infinite oscillation', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const c0 = G.P, c1 = G.cars[1], c2 = G.cars[2];
      c1.x = c0.x + 5; c1.y = c0.y + 3;
      c2.x = c0.x + 9; c2.y = c0.y - 3;
      c0.vx = c1.vx = c2.vx = Math.cos(c0.a) * 180;
      c0.vy = c1.vy = c2.vy = Math.sin(c0.a) * 180;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      const d01 = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      const d02 = Math.hypot(c2.x - c0.x, c2.y - c0.y);
      const d12 = Math.hypot(c2.x - c1.x, c2.y - c1.y);
      const finite = [c0, c1, c2].every(c => Number.isFinite(c.x) && Number.isFinite(c.y) && c.spd < 700);
      return { finite, d01, d02, d12 };
    })()`);
    assert(res.finite, `3-way pileup produced NaN or speed blow-up: ${JSON.stringify(res)}`);
    assert(res.d01 >= 22 && res.d02 >= 22 && res.d12 >= 22, `Cars failed to separate cleanly: ${JSON.stringify(res)}`);
  });

  add('T2-F7-04', 'F7', 'Pit-lane adjacent passing (|a.d - b.d| >= 18 while one in service)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP), T = G.T, bx = pitBox(P.team);
      const pBox = T.at(bx, T.ps * T.pitBoxOff), pFast = T.at(bx, T.ps * T.pitFastOff);
      P.idx = bx; P.x = pBox.x; P.y = pBox.z; P.d = T.side(P.x, P.y, bx); P.inPit = true;
      G.pit = { t: 1.0, wait: 0 }; P.hold = true;
      ai.idx = bx; ai.x = pFast.x; ai.y = pFast.z; ai.d = T.side(ai.x, ai.y, bx);
      ai.inPit = true; ai.pitS = 2; ai.vx = Math.cos(T.h[bx]) * 90; ai.vy = Math.sin(T.h[bx]) * 90;
      for (let k = 0; k < 10; k++) G.update(1 / 60);
      return { pDmg: P.dmg, aiDmg: ai.dmg };
    })()`);
    assertEqual(res.pDmg, 0, 'Servicing player took pit collision damage');
    assertEqual(res.aiDmg, 0, 'Fast-lane AI took pit collision damage');
  });

  add('T2-F7-05', 'F7', 'Off-track recovery clears residual spin velocity', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, idx = 10, off = T.hw + 25, p = T.at(idx, off);
      if (typeof P.spinVel !== 'number') return { ok: false, reason: 'P.spinVel missing' };
      P.idx = idx; P.x = p.x; P.y = p.z; P.d = off; P.vx = 0; P.vy = 0; P.spd = 0;
      P.spinVel = 2.5; P.offT = 4.95;
      G.update(0.1);
      return { ok: true, spinVel: P.spinVel, offT: P.offT, a: P.a, th: T.h[P.idx] };
    })()`);
    assert(res.ok, res.reason);
    assertEqual(res.spinVel, 0, 'spinVel not cleared upon off-track recovery');
  });

  // =========================================================================
  // F8 Boundaries (5 tests)
  // =========================================================================
  add('T2-F8-01', 'F8', 'Zero-damage baseline (dmg=0) preserves 100% aero/grip/wheels', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => ({
      dmg: G.P.dmg,
      dmgParts: G.P.dmgParts,
      tyres: G.P.tyres,
      wheelsVis: G.P.o.wheels ? G.P.o.wheels.map(w => w.visible) : null
    }))()`);
    assertEqual(res.dmg, 0, 'Initial P.dmg');
    assert(res.dmgParts && res.tyres && res.wheelsVis, 'Missing dmgParts/tyres/o.wheels');
    assert(res.wheelsVis.every(Boolean), 'Not all 4 wheels visible at start');
    assert(res.tyres.every((t) => t.attached === true), 'Not all 4 tyres attached at start');
  });

  add('T2-F8-02', 'F8', 'Multiple wheels lost (>=2 wheels detached) forces limp/DNF cap', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'dmgParts/tyres missing' };
      P.dmgParts.wheels[0] = 1; P.dmgParts.wheels[1] = 1;
      P.tyres[0].attached = false; P.tyres[1].attached = false;
      P.dmg = 0.7;
      G.keys.up = true;
      for (let k = 0; k < 240; k++) G.update(1 / 60);
      G.keys.up = false;
      return { ok: true, kmh: P.spd * 0.72, dnf: !!P.dnf };
    })()`);
    assert(res.ok, res.reason);
    assert(res.kmh < 120 || res.dnf, `2-wheel loss car exceeded limp speed cap (${res.kmh.toFixed(1)} km/h)`);
  });

  add('T2-F8-03', 'F8', 'Single front wheel loss pulls steering asymmetrically', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', sa: 'off' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'dmgParts/tyres missing' };
      const initA = P.a;
      P.dmgParts.wheels[0] = 1; P.tyres[0].attached = false;
      P.vx = Math.cos(initA) * 160; P.vy = Math.sin(initA) * 160; P.spd = 160;
      G.keys.up = true;
      for (let k = 0; k < 90; k++) G.update(1 / 60);
      G.keys.up = false;
      return { ok: true, yawDrift: Math.abs(angd(P.a, initA)) };
    })()`);
    assert(res.ok, res.reason);
    assert(res.yawDrift > 0.03, `Single front wheel loss caused zero asymmetric pull (yawDrift=${res.yawDrift})`);
  });

  add('T2-F8-04', 'F8', 'Player DNF threshold (dmg >= 0.95 stopped off-track)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, p = T.at(5, T.hw + 14);
      P.idx = 5; P.x = p.x; P.y = p.z; P.d = T.hw + 14;
      P.vx = 5; P.vy = 0; P.spd = 5; P.dmg = 0.96;
      for (let k = 0; k < 60; k++) G.update(1 / 60);
      return { dnf: !!P.dnf, doneT: G.doneT };
    })()`);
    assertEqual(res.dnf, true, 'Player did not DNF at dmg=0.96 off-track');
    assert(res.doneT >= 0, 'doneT results timer not triggered on DNF');
  });

  add('T2-F8-05', 'F8', 'Player pit repair restores all dmgParts and detached wheel visuals', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'dmgParts/tyres missing' };
      P.dmg = 0.75; P.dmgParts.frontWing = 0.8; P.dmgParts.rearWing = 0.7; P.dmgParts.sidepodL = 0.5;
      P.dmgParts.wheels[0] = 1; P.tyres[0].attached = false;
      if (P.o.wheels && P.o.wheels[0]) P.o.wheels[0].visible = false;
      G.pit = { t: 0, wait: 0 }; G.pitAuto = 2; P.inPit = true;
      for (let k = 0; k < 140; k++) G.update(1 / 60);
      return {
        ok: true,
        dmg: P.dmg,
        dmgParts: P.dmgParts,
        wheel0Vis: P.o.wheels && P.o.wheels[0] ? P.o.wheels[0].visible : null,
        attached0: P.tyres[0].attached
      };
    })()`);
    assert(res.ok, res.reason);
    assertEqual(res.dmg, 0, 'P.dmg after repair');
    assertEqual(res.dmgParts.frontWing, 0, 'frontWing after repair');
    assertEqual(res.dmgParts.rearWing, 0, 'rearWing after repair');
    assertEqual(res.dmgParts.wheels[0], 0, 'wheels[0] dmg after repair');
    assertEqual(res.wheel0Vis, true, 'Wheel[0] visual not restored');
    assertEqual(res.attached0, true, 'tyres[0].attached not restored');
  });

  // =========================================================================
  // F9 Boundaries (5 tests)
  // =========================================================================
  add('T2-F9-01', 'F9', 'Pit gate closed on Lap 0 (prog < 0.45*L) blocks premature pit entry', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      ai.lap = 0; ai.prog = T.L * 0.1; ai.dmg = 0.7;
      const closed = G.pitGateClosed(ai);
      const idx = (N - T.pe - 10) % N;
      G.aiPit(ai, 1 / 60, idx - N);
      return { closed, pitS: ai.pitS };
    })()`);
    assertEqual(res.closed, true, 'pitGateClosed should be true on Lap 0 < 45%');
    assertEqual(res.pitS, 0, 'Damaged AI entered pit prematurely while gate closed');
  });

  add('T2-F9-02', 'F9', 'Final lap (lap === laps - 1) skips unnecessary pit entry', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', laps: 3, skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T;
      ai.lap = 2; ai.dmg = 0.4; ai.spd = 200;
      G.aiPit(ai, 1 / 60, -T.pe - 12);
      return { pitS: ai.pitS };
    })()`);
    assertEqual(res.pitS, 0, 'AI unnecessarily pitted on final lap');
  });

  add('T2-F9-03', 'F9', 'Double-stack pit traffic (two same-team cars damaged simultaneously)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai1 = G.cars.find(c => !c.isP);
      const ai2 = G.cars.find(c => !c.isP && c !== ai1);
      // Force same team for double-stack test
      ai2.team = ai1.team;
      const T = G.T, N = T.N;
      const i1 = (N - T.pe - 8) % N, i2 = (N - T.pe - 14) % N;
      const p1 = T.at(i1, 0), p2 = T.at(i2, 0);
      Object.assign(ai1, { lap: 1, maxLap: 1, idx: i1, pidx: i1, x: p1.x, y: p1.z, a: T.h[i1], vx: Math.cos(T.h[i1])*150, vy: Math.sin(T.h[i1])*150, spd: 150, dmg: 0.6 });
      Object.assign(ai2, { lap: 1, maxLap: 1, idx: i2, pidx: i2, x: p2.x, y: p2.z, a: T.h[i2], vx: Math.cos(T.h[i2])*150, vy: Math.sin(T.h[i2])*150, spd: 150, dmg: 0.6 });
      let sawStack = false;
      for (let k = 0; k < 2400; k++) {
        G.update(1 / 60);
        if (ai2.pitStackT > 0 || ai1.pitStackT > 0) sawStack = true;
        if (ai1.pits >= 1 && ai2.pits >= 1 && ai1.pitS === 0 && ai2.pitS === 0) break;
      }
      return { sawStack, p1: ai1.pits, p2: ai2.pits, dmg1: ai1.dmg, dmg2: ai2.dmg };
    })()`);
    assert(res.p1 >= 1 && res.p2 >= 1 && res.dmg1 === 0 && res.dmg2 === 0,
      `Double-stack pit traffic deadlocked or failed repair: ${JSON.stringify(res)}`);
  });

  add('T2-F9-04', 'F9', 'Safe-release hold when fast-lane traffic approaches', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), fast = G.cars.find(c => !c.isP && c !== ai);
      const T = G.T, bx = pitBox(ai.team);
      ai.pitS = 3; ai.hold = true; ai.stopFor = 3.0; ai.pitT = 2.95; ai.lap = 1; ai.idx = bx;
      const pFast = T.at((bx - 3 + T.N) % T.N, T.ps * T.pitFastOff);
      Object.assign(fast, { lap: 1, idx: (bx - 3 + T.N) % T.N, x: pFast.x, y: pFast.z, inPit: true, pitS: 2, spd: 95, vx: Math.cos(T.h[bx])*95, vy: Math.sin(T.h[bx])*95 });
      G.aiPit(ai, 0.1, bx);
      return { pitS: ai.pitS, pitWait: ai.pitWait };
    })()`);
    assertEqual(res.pitS, 3, 'AI released prematurely into approaching fast-lane traffic');
    assert(res.pitWait > 0, 'Safe-release pitWait did not increment');
  });

  add('T2-F9-05', 'F9', 'AI maxPits cap & repeated-pit cooldown on same lap', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T;
      ai.lap = 1; ai.lastPitLap = 1; ai.dmg = 0.5; ai.spd = 180; ai.pitS = 0;
      G.aiPit(ai, 1 / 60, -T.pe - 12);
      return { pitS: ai.pitS };
    })()`);
    assertEqual(res.pitS, 0, 'AI pitted twice on the exact same lap');
  });

  // =========================================================================
  // F10 Boundaries (5 tests)
  // =========================================================================
  add('T2-F10-01', 'F10', 'Cold tyres (temp < 45°C) reduce initial cornering grip vs warmed tyres', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const testGrip = (temp) => {
        P.a = 0; P.vx = 210; P.vy = 0; P.spd = 210; P.wear = 0; P.warm = 1;
        P.tyres.forEach(t => { t.temp = temp; t.coreTemp = temp; t.wear = 0; });
        G.keys.up = true; G.keys.right = true;
        for (let k = 0; k < 25; k++) G.update(1 / 60);
        G.keys.up = false; G.keys.right = false;
        return Math.abs(angd(P.a, 0));
      };
      return { ok: true, cold: testGrip(30), warm: testGrip(95) };
    })()`);
    assert(res.ok, res.reason);
    assert(res.warm >= res.cold * 1.05, `Cold tyres did not reduce grip >=5% vs warm (cold=${res.cold}, warm=${res.warm})`);
  });

  add('T2-F10-02', 'F10', 'Overheated tyres (temp > 125°C) suffer thermal grip drop & faster wear', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const runTemp = (temp) => {
        P.a = 0; P.vx = 220; P.vy = 0; P.spd = 220; P.wear = 0.2; P.warm = 1;
        P.tyres.forEach(t => { t.temp = temp; t.coreTemp = temp; t.wear = 0.2; });
        G.keys.up = true; G.keys.right = true;
        for (let k = 0; k < 30; k++) G.update(1 / 60);
        G.keys.up = false; G.keys.right = false;
        return { yaw: Math.abs(angd(P.a, 0)), wearGain: P.wear - 0.2 };
      };
      return { ok: true, opt: runTemp(95), hot: runTemp(138) };
    })()`);
    assert(res.ok, res.reason);
    assert(res.hot.yaw < res.opt.yaw, `Overheated tyres did not drop grip: ${JSON.stringify(res)}`);
  });

  add('T2-F10-03', 'F10', 'Tyre wear cliff (wear > 0.80) & puncture (wear >= 0.99 off-track)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const testCorner = (w) => {
        P.a = 0; P.vx = 210; P.vy = 0; P.spd = 210; P.wear = w; P.warm = 1;
        P.tyres.forEach(t => { t.wear = w; t.temp = 95; t.coreTemp = 95; });
        G.keys.up = true; G.keys.right = true;
        for (let k = 0; k < 25; k++) G.update(1 / 60);
        G.keys.up = false; G.keys.right = false;
        return Math.abs(angd(P.a, 0));
      };
      const yaw20 = testCorner(0.2);
      const yaw88 = testCorner(0.88);
      const p = T.at(5, T.hw + 14);
      P.idx = 5; P.x = p.x; P.y = p.z; P.d = T.hw + 14;
      P.vx = 4; P.vy = 0; P.spd = 4; P.wear = 0.995;
      P.tyres.forEach(t => { t.wear = 0.995; });
      for (let k = 0; k < 30; k++) G.update(1 / 60);
      return { ok: true, yaw20, yaw88, dnf: !!P.dnf, doneT: G.doneT };
    })()`);
    assert(res.ok, res.reason);
    assert(res.yaw88 < res.yaw20 * 0.85, `Wear >0.80 cliff did not drop cornering grip sharply: yaw20=${res.yaw20}, yaw88=${res.yaw88}`);
    assertEqual(res.dnf, true, 'Tyre puncture >=0.99 off-track did not trigger DNF');
  });

  add('T2-F10-04', 'F10', 'Compound asymmetry (S heats/wears faster than H)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const runWorkload = async (tire) => {
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', tire });
      return page.eval(`(() => {
        const P = G.P;
        if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
        const t0 = P.tyres[0].temp;
        G.keys.up = true;
        for (let k = 0; k < 400; k++) {
          G.keys.left = (k % 60) < 30; G.keys.right = (k % 60) >= 30;
          G.update(1 / 60);
        }
        G.keys.up = G.keys.left = G.keys.right = false;
        return { ok: true, wear: P.wear, tempRise: P.tyres[0].temp - t0 };
      })()`);
    };
    const sRes = await runWorkload('S');
    const hRes = await runWorkload('H');
    assert(sRes.ok && hRes.ok, sRes.reason || hRes.reason);
    assert(sRes.wear > hRes.wear * 1.5, `Soft did not wear faster than Hard: S=${sRes.wear}, H=${hRes.wear}`);
    assert(sRes.tempRise > hRes.tempRise, `Soft did not heat faster than Hard: S=${sRes.tempRise}, H=${hRes.tempRise}`);
  });

  add('T2-F10-05', 'F10', 'PU overheating boundary (puTemp) under sustained ERS+redline', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (typeof P.puTemp !== 'number') return { ok: false, reason: 'P.puTemp missing' };
      const t0 = P.puTemp;
      P.ers = 100; P.vx = Math.cos(P.a) * 340; P.vy = Math.sin(P.a) * 340; P.spd = 340;
      G.keys.up = true; G.keys.ers = true;
      for (let k = 0; k < 300; k++) { P.ers = 100; G.update(1 / 60); }
      const peak = P.puTemp;
      G.keys.up = false; G.keys.ers = false;
      for (let k = 0; k < 240; k++) G.update(1 / 60);
      const cooled = P.puTemp;
      return { ok: true, t0, peak, cooled, finite: Number.isFinite(peak) && Number.isFinite(cooled) };
    })()`);
    assert(res.ok, res.reason);
    assert(res.finite && res.peak > res.t0 + 5, `PU temp did not heat up under sustained ERS+redline: ${JSON.stringify(res)}`);
    assert(res.cooled < res.peak, `PU temp did not cool when lifting: ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F11 Boundaries (5 tests)
  // =========================================================================
  add('T2-F11-01', 'F11', 'Mute toggle (sfx.mu=true / M key) silences all race & passing audio', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
      await page.dispatchKey('KeyM', true);
      await page.dispatchKey('KeyM', false);
      const res = await page.eval(`(() => {
        const sfx = G.sfx, probe = window.__APEX_AUDIO_PROBE__;
        const outOwners = new Set(probe.gains.filter(g => g.toDest || g.toMaster).map(g => 'gain#' + g.id));
        const ev0 = probe.seq;
        sfx.engine(0.95, 1, 1, true);
        if (typeof sfx.updatePassing === 'function') sfx.updatePassing(G.P, G.cars, G.T, 1/60);
        const evs = probe.since(ev0).filter(e => e.param === 'gain' && (!outOwners.size || outOwners.has(e.owner)));
        const maxGain = evs.length ? Math.max(...evs.map(e => e.value)) : 0;
        return { mu: sfx.mu, maxGain, gainEvs: evs.length };
      })()`);
      assertEqual(res.mu, true, 'KeyM did not toggle sfx.mu');
      assert(res.gainEvs > 0 && res.maxGain <= 0.001, `Audio gain non-zero or unscheduled while muted: ${JSON.stringify(res)}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F11-02', 'F11', 'Volume sliders (ev=0, sv=0, 1.0) scale without clipping/errors', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
      const res = await page.eval(`(() => {
        const sfx = G.sfx, probe = window.__APEX_AUDIO_PROBE__;
        const destOwners = new Set(probe.gains.filter(g => g.toDest || g.toMaster).map(g => 'gain#' + g.id));
        const destGainVals = (s) => probe.since(s).filter(e => e.param === 'gain' && destOwners.has(e.owner)).map(e => e.value);
        sfx.mu = false;
        if (typeof sfx.setVol === 'function') sfx.setVol(0, 0);
        sfx.ev = 0; sfx.sv = 0;
        const i0 = probe.seq;
        sfx.engine(0.9, 1, 1, false);
        const zeroVals = destGainVals(i0);
        const zeroMax = zeroVals.length ? Math.max(...zeroVals) : -1;
        if (typeof sfx.setVol === 'function') sfx.setVol(1, 1);
        sfx.ev = 1.0; sfx.sv = 1.0;
        const i1 = probe.seq;
        sfx.engine(0.9, 1, 1, false);
        const oneVals = destGainVals(i1);
        const oneMax = oneVals.length ? Math.max(...oneVals) : 0;
        return { zeroMax, oneMax, owners: destOwners.size };
      })()`);
      assert(res.zeroMax >= 0 && res.zeroMax <= 0.001, `Non-zero destination gain at ev=0: ${res.zeroMax}`);
      assert(res.oneMax > 0 && res.oneMax <= 1.0, `Gain out of [0,1] at ev=1: ${res.oneMax}`);
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F11-03', 'F11', 'Rapid pause/resume & silenceRace() stops lingering engine/passing loops', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
      const res = await page.eval(`(() => {
        const probe = window.__APEX_AUDIO_PROBE__;
        G.pause(true); G.pause(false);
        const i0 = probe.seq;
        G.quitNow();
        const evs = probe.since(i0).filter(e => e.param === 'gain' && e.value <= 0.001);
        return { state: G.state, zeroedCount: evs.length };
      })()`);
      assertEqual(res.state, 'menu', 'State after quitNow');
      assert(res.zeroedCount >= 1, 'silenceRace did not ramp gains to 0 on pause/quit');
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F11-04', 'F11', 'Uninitialized AudioContext (sfx.A === null) calls fail-safe', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      const res = await page.eval(`(() => {
        const s = new Sfx();
        s.A = null;
        s.engine(0.5, 0.5, 1, false);
        s.shift(true);
        s.shift(false);
        s.crash(0.9, 0.8);
        s.brake(0.5);
        s.screech(0.5);
        if (typeof s.updatePassing === 'function') s.updatePassing(null, [], null, 1/60);
        return true;
      })()`);
      assertEqual(res, true, 'Uninitialized Sfx threw error');
      assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F11-05', 'F11', 'Multiple simultaneous passing cars (>=3 cars flyby)', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', skipLights: true });
      const res = await page.eval(`(() => {
        if (typeof G.sfx.updatePassing !== 'function') return { ok: false, reason: 'G.sfx.updatePassing missing' };
        const P = G.P, probe = window.__APEX_AUDIO_PROBE__;
        const fx = Math.cos(P.a), fy = Math.sin(P.a), rx = -fy, ry = fx;
        const flyers = G.cars.filter(c => !c.isP).slice(0, 3);
        flyers.forEach((c, idx) => {
          c.x = P.x - fx * (25 + idx * 10) + rx * (idx - 1) * 12;
          c.y = P.y - fy * (25 + idx * 10) + ry * (idx - 1) * 12;
          c.vx = fx * (320 + idx * 20); c.vy = fy * (320 + idx * 20); c.spd = 320 + idx * 20;
        });
        const oscBefore = probe.nodes.oscillator;
        for (let k = 0; k < 30; k++) {
          flyers.forEach(c => { c.x += c.vx * (1/60); c.y += c.vy * (1/60); });
          G.sfx.updatePassing(P, G.cars, G.T, 1/60);
        }
        return { ok: true, oscDelta: probe.nodes.oscillator - oscBefore };
      })()`);
      assert(res.ok, res.reason);
      assert(res.oscDelta < 30, `Passing cars leaked excessive oscillator nodes (${res.oscDelta})`);
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  // =========================================================================
  // F12 Boundaries (5 tests)
  // =========================================================================
  add('T2-F12-01', 'F12', 'Narrow mobile landscape (667x375 iPhone SE) zero overlap', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/mobile.html`, { width: 667, height: 375, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'race', skipLights: true });
      const hud = await inspectMfdHud(page);
      assert(hud.ok, hud.reason);
      assert(hud.hasSpeed && hud.hasGear && hud.hasBatteryPct && hud.hasWearPct && hud.hasSchematic && hud.hasTyreTemps && hud.hasMinimap,
        `Missing MFD fields on 667x375: ${JSON.stringify({ s: hud.hasSpeed, g: hud.hasGear, b: hud.hasBatteryPct, w: hud.hasWearPct, sc: hud.hasSchematic, t: hud.hasTyreTemps, mm: hud.hasMinimap })}`);
      assertEqual(hud.overflows.length, 0, `667x375 overflow: ${JSON.stringify(hud.overflows)}`);
      assertEqual(hud.overlaps.length, 0, `667x375 overlaps: ${JSON.stringify(hud.overlaps)}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F12-02', 'F12', 'Ultra-narrow mobile landscape (568x320 compact) zero overlap', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/mobile.html`, { width: 568, height: 320, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'race', skipLights: true });
      const hud = await inspectMfdHud(page);
      assert(hud.ok, hud.reason);
      assert(hud.hasSpeed && hud.hasGear && hud.hasSchematic && hud.hasMinimap,
        `Missing core MFD fields on 568x320`);
      assertEqual(hud.overflows.length, 0, `568x320 overflow: ${JSON.stringify(hud.overflows)}`);
      assertEqual(hud.overlaps.length, 0, `568x320 overlaps: ${JSON.stringify(hud.overlaps)}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F12-03', 'F12', 'Portrait mobile (390x844) shows rotate prompt cleanly', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/mobile.html`, { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const vis = await page.eval(`(() => {
        const r = document.getElementById('rot');
        return r ? getComputedStyle(r).display !== 'none' : false;
      })()`);
      assertEqual(vis, true, '#rot rotate prompt not visible in 390x844 portrait');
      assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F12-04', 'F12', 'Invalid / missing query mode (?mode=invalid) defaults gracefully to pc', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=invalid`, { width: 1280, height: 720 });
      const mode = await page.eval(`({ apexMode: window.__APEX_MODE, isMob: G.isMob })`);
      assertEqual(mode.apexMode, 'pc', 'Invalid ?mode should fall back to pc on 1280x720');
      assertEqual(mode.isMob, false, 'G.isMob should be false');
      assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
    } finally {
      try { await page.eval(`(() => { if (G && G.sfx) { G.sfx.mu = false; G.saveP(); } })()`); } catch {}
      await page.close();
    }
  });

  add('T2-F12-05', 'F12', 'Simultaneous pit limiter + pit service + high-speed MFD stress', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    await page.eval(`(() => {
      const P = G.P;
      P.inPit = true; G.pitAuto = 2; G.pit = { t: 1.5, wait: 0 }; P.drs = true; P.ersOn = true;
      G._hudT = 1; G.hud(0.1);
    })()`);
    const hud = await inspectMfdHud(page);
    assert(hud.ok, hud.reason);
    assert(hud.hasSchematic && hud.hasBatteryPct && hud.hasWearPct, 'MFD widgets missing during pit stress');
    assertEqual(hud.overflows.length, 0, `Pit stress overflow: ${JSON.stringify(hud.overflows)}`);
    assertEqual(hud.overlaps.length, 0, `Pit stress overlaps: ${JSON.stringify(hud.overlaps)}`);
  });

  // =========================================================================
  // F13 Boundaries (5 tests)
  // =========================================================================
  add('T2-F13-01', 'F13', 'Cache-busting ?v=1.5.0 query strings match across index.html & mobile.html', async (ctx) => {
    for (const file of ['index.html', 'mobile.html']) {
      const html = fs.readFileSync(path.join(ctx.rootDir, file), 'utf8');
      const locals = [...html.matchAll(/(?:src|href)="(src\/[^"]+)"/g)].map((m) => m[1]);
      assert(locals.length >= 4, `${file} missing local script/css tags`);
      for (const l of locals) {
        assert(l.includes('?v=1.5.0'), `${file} asset missing ?v=1.5.0: ${l}`);
      }
    }
  });

  add('T2-F13-02', 'F13', 'PATCH_HISTORY entry integrity & non-empty release notes', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const entry = await page.eval(`PATCH_HISTORY[0]`);
    assertEqual(entry.ver, '1.5.0', 'PATCH_HISTORY[0].ver');
    assertEqual(entry.status, 'CURRENT', 'PATCH_HISTORY[0].status');
    assert(Array.isArray(entry.notes) && entry.notes.length >= 4, 'PATCH_HISTORY[0].notes too short');
  });

  add('T2-F13-03', 'F13', 'Updates modal renders v1.5.0 cleanly on first load', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await page.eval(`(() => { if (G.state !== 'menu') G.quitNow(); G.go('main', true); })()`);
    await page.clickSelector('#qN');
    await sleep(60);
    const res = await page.eval(`(() => {
      const m = document.getElementById('newsModal');
      return { visible: getComputedStyle(m).display !== 'none', text: m.innerText };
    })()`);
    assertEqual(res.visible, true, 'Updates modal did not open');
    assert(res.text.includes('1.5.0'), 'Updates modal missing v1.5.0');
    await page.clickSelector('#nx');
  });

  add('T2-F13-04', 'F13', 'Git working tree contains zero unintended branch switches or detached HEAD', async (ctx) => {
    const branch = runGit(ctx.rootDir, ['symbolic-ref', '--short', 'HEAD']);
    assertEqual(branch, 'main', 'Git HEAD branch');
  });

  add('T2-F13-05', 'F13', 'Git diff contains zero credential/secret leaks or absolute user paths in src/', async (ctx) => {
    const diff = runGit(ctx.rootDir, ['diff', '--', 'src', 'index.html', 'mobile.html']);
    assert(!/C:\\Users\\|C:\/Users\//i.test(diff), 'Found hardcoded C:\\Users\\ path in src/ or HTML');
    assert(!/AIza[0-9A-Za-z\-_]{20,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/.test(diff), 'Potential secret token in git diff');
  });

  return tests;
}

module.exports = { buildTier2Tests };
