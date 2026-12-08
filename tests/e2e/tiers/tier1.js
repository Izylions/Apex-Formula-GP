'use strict';

const fs = require('fs');
const path = require('path');
const { assert, assertEqual, fail } = require('../lib/assert');
const glb = require('../lib/glb');
const {
  PERMANENT_TRACKS,
  STREET_TRACKS,
  TRACK_INDEX,
  trackGlbPath,
  glbPath,
  runGit,
  walkFiles,
  startCleanSession,
  inspectMfdHud
} = require('../lib/helpers');

const FENCE_NODE_RE = /^(FIA_CatchFence_Posts|FenceCable_|FenceMesh_)/i;

function buildTier1Tests() {
  const tests = [];
  const add = (id, feature, name, fn) => tests.push({ id, tier: 1, feature, name, fn });

  // =========================================================================
  // F1: Permanent Circuit Barrier Cleanup (5 tests)
  // =========================================================================
  add('T1-F1-01', 'F1', 'Sepang & Monza GLBs free of catch-fence nodes', async (ctx) => {
    for (const id of ['sepang', 'monza']) {
      const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
      const fences = glb.findNodes(p, FENCE_NODE_RE);
      const mats = glb.listMaterials(p);
      assertEqual(fences.length, 0, `${id}.glb catch-fence nodes (${fences.map((f) => f.name).join(',')})`);
      assert(!mats.includes('Trk_FencePost') && !mats.includes('Trk_FenceMesh'),
        `${id}.glb still contains fence materials: ${mats.join(',')}`);
    }
  });

  add('T1-F1-02', 'F1', 'Spa & Silverstone GLBs free of catch-fence nodes', async (ctx) => {
    for (const id of ['spa', 'silver']) {
      const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
      const fences = glb.findNodes(p, FENCE_NODE_RE);
      assertEqual(fences.length, 0, `${id}.glb catch-fence nodes (${fences.map((f) => f.name).join(',')})`);
      const kerbs = glb.findNodes(p, /^Kerb3D_/i);
      const armco = glb.findNodes(p, /^Armco_/i);
      assert(kerbs.length > 0, `${id}.glb missing Kerb3D_* nodes`);
      assert(armco.length > 0, `${id}.glb missing Armco_* nodes`);
    }
  });

  add('T1-F1-03', 'F1', 'Imola & Bahrain GLBs free of catch-fence nodes', async (ctx) => {
    for (const id of ['imola', 'bahrain']) {
      const p = glb.parseGlb(trackGlbPath(ctx.rootDir, id));
      assertEqual(p.header.version, 2, `${id}.glb version`);
      const bufCheck = glb.validateBuffers(p);
      assert(bufCheck.ok && bufCheck.totalVerts > 0, `${id}.glb buffer validation: ${bufCheck.errors.join('; ')}`);
      const fences = glb.findNodes(p, FENCE_NODE_RE);
      assertEqual(fences.length, 0, `${id}.glb catch-fence nodes (${fences.map((f) => f.name).join(',')})`);
    }
  });

  add('T1-F1-04', 'F1', 'Permanent circuit config trackCfg disables catch-fence', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const ids = ${JSON.stringify(PERMANENT_TRACKS)};
      return ids.map(id => ({ id, catchFence: trackCfg(id).catchFence }));
    })()`);
    for (const r of res) {
      assertEqual(r.catchFence, false, `trackCfg(${r.id}).catchFence`);
    }
  });

  add('T1-F1-05', 'F1', 'Runtime permanent circuit scene has zero catch-fence meshes on PC', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const hits = [];
      G.root.traverse(o => {
        if (/fence|catchfence|cable/i.test(o.name || '') && o.visible) hits.push(o.name);
      });
      return { hits, track: G.T && G.curTrack };
    })()`);
    assertEqual(res.hits.length, 0, `Visible fence meshes on sepang: ${res.hits.join(',')}`);
    assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
    assertEqual(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join('; ')}`);
  });

  // =========================================================================
  // F2: Street Circuit Barrier Retention (5 tests)
  // =========================================================================
  add('T1-F2-01', 'F2', 'Marina Bay GLB retains catch-fence posts, cables & mesh', async (ctx) => {
    const p = glb.parseGlb(trackGlbPath(ctx.rootDir, 'marina'));
    assert(glb.findNodes(p, /^FIA_CatchFence_Posts$/i).length > 0, 'marina.glb missing FIA_CatchFence_Posts');
    assert(glb.findNodes(p, /^FenceCable_/i).length > 0, 'marina.glb missing FenceCable_*');
    assert(glb.findNodes(p, /^FenceMesh_/i).length > 0, 'marina.glb missing FenceMesh_*');
    assert(glb.findNodes(p, /^WallCap_/i).length > 0, 'marina.glb missing WallCap_*');
    const mats = glb.listMaterials(p);
    assert(mats.includes('Trk_FencePost'), 'marina.glb missing Trk_FencePost material');
    assert(mats.includes('Trk_FenceMesh'), 'marina.glb missing Trk_FenceMesh material');
  });

  add('T1-F2-02', 'F2', 'Monaco GLB retains catch-fence & wall caps', async (ctx) => {
    const p = glb.parseGlb(trackGlbPath(ctx.rootDir, 'monaco'));
    assert(glb.findNodes(p, /^FIA_CatchFence_Posts$/i).length > 0, 'monaco.glb missing FIA_CatchFence_Posts');
    assert(glb.findNodes(p, /^FenceCable_/i).length > 0, 'monaco.glb missing FenceCable_*');
    assert(glb.findNodes(p, /^FenceMesh_/i).length > 0, 'monaco.glb missing FenceMesh_*');
    assert(glb.findNodes(p, /^WallCap_/i).length > 0, 'monaco.glb missing WallCap_*');
  });

  add('T1-F2-03', 'F2', 'Jeddah GLB retains catch-fence & wall caps', async (ctx) => {
    const p = glb.parseGlb(trackGlbPath(ctx.rootDir, 'jeddah'));
    assert(glb.findNodes(p, /^FIA_CatchFence_Posts$/i).length > 0, 'jeddah.glb missing FIA_CatchFence_Posts');
    assert(glb.findNodes(p, /^FenceCable_/i).length > 0, 'jeddah.glb missing FenceCable_*');
    assert(glb.findNodes(p, /^FenceMesh_/i).length > 0, 'jeddah.glb missing FenceMesh_*');
    assert(glb.findNodes(p, /^WallCap_/i).length > 0, 'jeddah.glb missing WallCap_*');
  });

  add('T1-F2-04', 'F2', 'Street circuit trackCfg enables catch-fence', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const ids = ${JSON.stringify(STREET_TRACKS)};
      return ids.map(id => ({ id, catchFence: trackCfg(id).catchFence }));
    })()`);
    for (const r of res) {
      assertEqual(r.catchFence, true, `trackCfg(${r.id}).catchFence`);
    }
  });

  add('T1-F2-05', 'F2', 'Runtime street circuit renders visible catch-fences on PC', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'practice' });
    const res = await page.eval(`(() => {
      const vis = [];
      G.root.traverse(o => {
        if (o.isMesh && F_RE.test(o.name || '') && o.visible) {
          const box = new THREE.Box3().setFromObject(o);
          const sz = box.getSize(new THREE.Vector3());
          if (sz.x > 0 && sz.y > 0 && sz.z > 0) vis.push(o.name);
        }
      });
      return { visCount: vis.length, sample: vis.slice(0, 5) };
    })()`.replace('F_RE', '/^(FIA_CatchFence_Posts|FenceCable_|FenceMesh_)/i'));
    assert(res.visCount >= 3, `Expected visible catch-fence meshes on marina, got ${res.visCount}`);
  });

  // =========================================================================
  // F3: Articulated & Damageable Car GLB (5 tests)
  // =========================================================================
  add('T1-F3-01', 'F3', 'f1_car_v15.glb contains articulated front & rear wing flap nodes', async (ctx) => {
    const p = glb.parseGlb(glbPath(ctx.rootDir, 'f1_car_v15.glb'));
    const drs = glb.hasAnimationOrPivot(p, /^DRS_Flap$/i);
    assert(drs.found && drs.hasPivot, 'f1_car_v15.glb missing DRS_Flap with hinge pivot translation');
    const fw = glb.hasAnimationOrPivot(p, /^FW_Flap/i);
    const fwCount = fw.details ? fw.details.length : 0;
    assert(fw.found && fwCount >= 2, `Expected >=2 FW_Flap* nodes, found ${fwCount}`);
    assert(fw.hasPivot, 'FW_Flap* nodes lack distinct non-zero hinge pivot translations');
  });

  add('T1-F3-02', 'F3', 'f1_car_v15.glb contains separable damageable body & wheel nodes', async (ctx) => {
    const p = glb.parseGlb(glbPath(ctx.rootDir, 'f1_car_v15.glb'));
    assert(glb.findNodes(p, /^FrontWing$/i).length === 1, 'Missing FrontWing node');
    assert(glb.findNodes(p, /^RearWing$/i).length === 1, 'Missing separate RearWing node');
    assert(glb.findNodes(p, /^(Nose|Chassis_Nose)$/i).length >= 1, 'Missing Nose / Chassis_Nose node');
    assert(glb.findNodes(p, /^Sidepod_L$/i).length === 1, 'Missing Sidepod_L node');
    assert(glb.findNodes(p, /^Sidepod_R$/i).length === 1, 'Missing Sidepod_R node');
    for (const w of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
      assert(glb.findNodes(p, new RegExp(`^${w}$`, 'i')).length === 1, `Missing ${w} node`);
    }
  });

  add('T1-F3-03', 'F3', 'ASSETS.buildCar() returns complete v1.5.0 contract handles', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const o = ASSETS.buildCar(TEAMS[0], 'S', 16);
      if (!o) return { ok: false, reason: 'buildCar returned null' };
      return {
        ok: true,
        hasG: !!o.g,
        hasRoot: !!o.root,
        hasFw: !!o.fw && o.fw.children.length > 0,
        fwFlapsLen: Array.isArray(o.fwFlaps) ? o.fwFlaps.length : -1,
        hasFlap: !!o.flap && o.flap.children.length > 0,
        hasRw: !!o.rw && o.rw.children.length > 0,
        hasNose: !!o.nose && (o.nose.isMesh || o.nose.children.length > 0),
        hasSidepodL: !!o.sidepodL && (o.sidepodL.isMesh || o.sidepodL.children.length > 0),
        hasSidepodR: !!o.sidepodR && (o.sidepodR.isMesh || o.sidepodR.children.length > 0),
        wheelsLen: Array.isArray(o.wheels) ? o.wheels.filter(w => w && (w.isMesh || w.children.length > 0)).length : -1,
        fwLLen: Array.isArray(o.fwL) ? o.fwL.length : -1,
        spLen: Array.isArray(o.sp) ? o.sp.length : -1,
        bdLen: Array.isArray(o.bd) ? o.bd.length : -1,
        hasSw: !!o.sw,
        hasHelm: !!o.helm,
        hasRl: !!o.rl
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.hasG && res.hasRoot && res.hasFw && res.hasFlap, `Missing core handles: ${JSON.stringify(res)}`);
    assert(res.fwFlapsLen >= 2, `Expected fwFlaps.length >= 2, got ${res.fwFlapsLen}`);
    assert(res.hasRw, 'o.rw missing or empty');
    assert(res.hasNose, 'o.nose missing or empty');
    assert(res.hasSidepodL && res.hasSidepodR, 'o.sidepodL/R missing or empty');
    assertEqual(res.wheelsLen, 4, 'Valid wheel handles count');
    assertEqual(res.bdLen, 4, 'Brake disc material handles count');
    assert(res.hasSw && res.hasHelm && res.hasRl, 'Missing sw/helm/rl handles');
  });

  add('T1-F3-04', 'F3', 'Front wing flap pivots rotate locally without detaching from endplates', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const o = ASSETS.buildCar(TEAMS[0], 'S', 16);
      if (!o || !o.fwFlaps || o.fwFlaps.length < 2) return { ok: false, reason: 'fwFlaps missing' };
      o.g.updateMatrixWorld(true);
      const fwBox = new THREE.Box3().setFromObject(o.fw);
      const before = o.fwFlaps.map(f => new THREE.Box3().setFromObject(f).getCenter(new THREE.Vector3()).y);
      o.fwFlaps.forEach(f => { f.rotation.z = 0.25; });
      o.g.updateMatrixWorld(true);
      const afterBoxes = o.fwFlaps.map(f => {
        const b = new THREE.Box3().setFromObject(f);
        return { minZ: b.min.z, maxZ: b.max.z, cy: b.getCenter(new THREE.Vector3()).y };
      });
      const yDelta = Math.max(...afterBoxes.map((b, i) => Math.abs(b.cy - before[i])));
      const insideZ = afterBoxes.every(b => b.minZ >= fwBox.min.z - 0.5 && b.maxZ <= fwBox.max.z + 0.5);
      return { ok: true, yDelta, insideZ };
    })()`);
    assert(res.ok, res.reason);
    assert(res.insideZ, 'Front wing flaps protruded outside FrontWing endplate lateral Z bounds');
    assert(res.yDelta > 0.01, `Front wing flaps vertical center barely moved on 0.25 rad rotation (${res.yDelta})`);
  });

  add('T1-F3-05', 'F3', 'Rear wing, nose, sidepods & wheels toggle/deform independently', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      const o = ASSETS.buildCar(TEAMS[0], 'M', 44);
      if (!o || !o.rw || !o.nose || !o.sidepodL || !o.sidepodR || !o.wheels || o.wheels.length < 4) {
        return { ok: false, reason: 'Missing separable part handles' };
      }
      o.rw.visible = false;
      const rwCheck = o.nose.visible && o.sidepodL.visible && o.sidepodR.visible && o.wheels.every(w => w.visible);
      o.rw.visible = true;
      o.wheels[0].visible = false;
      const whCheck = o.wheels[1].visible && o.wheels[2].visible && o.wheels[3].visible && o.fw.visible;
      o.sidepodL.scale.set(0.85, 0.9, 0.85);
      const spCheck = o.sidepodR.scale.x === 1 && o.sidepodR.visible;
      return { ok: true, rwCheck, whCheck, spCheck };
    })()`);
    assert(res.ok, res.reason);
    assert(res.rwCheck && res.whCheck && res.spCheck, `Part mutation leaked to siblings: ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F4: Wing Animation on DRS / ERS / Boost (5 tests)
  // =========================================================================
  add('T1-F4-01', 'F4', 'DRS activation visibly opens rear & front wing flaps', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0];
      const idx = (dz[0] + 6) % T.N;
      const leadIdx = (idx + 3) % T.N;
      const pPos = T.at(idx, 0), lPos = T.at(leadIdx, 0);
      P.lap = 1; P.maxLap = 1; P.idx = idx; P.pidx = idx;
      P.x = pPos.x; P.y = pPos.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 340; P.vy = Math.sin(P.a) * 340; P.spd = 340; P.brk = 0; P.thr = 1;
      const lead = G.cars.find(c => !c.isP);
      lead.lap = 1; lead.idx = leadIdx; lead.pidx = leadIdx;
      lead.x = lPos.x; lead.y = lPos.z; lead.a = T.h[leadIdx];
      lead.vx = Math.cos(lead.a) * 330; lead.vy = Math.sin(lead.a) * 330; lead.spd = 330;
      const baseFlap = P.o.flap ? P.o.flap.rotation.z : 0;
      const baseFw = (P.o.fwFlaps || []).map(f => f.rotation.z);
      G.keys.up = true;
      for (let k = 0; k < 40; k++) { G.update(1 / 60); G.frame(1 / 60, 1); }
      const afterFw = (P.o.fwFlaps || []).map(f => f.rotation.z);
      const fwDelta = afterFw.length ? Math.max(...afterFw.map((v, i) => Math.abs(v - baseFw[i]))) : 0;
      return {
        drs: P.drs, drsAv: P.drsAv, drsOpen: P.drsOpen,
        flapRot: P.o.flap ? P.o.flap.rotation.z : 0,
        baseFlap, fwDelta, fwCount: afterFw.length
      };
    })()`);
    assert(res.drs && res.drsOpen > 0.85, `DRS did not open on straight: ${JSON.stringify(res)}`);
    assert(Math.abs(res.flapRot) > 0.35, `Rear flap rotation too small: ${res.flapRot}`);
    assert(res.fwCount >= 2 && res.fwDelta > 0.05, `Front wing flaps did not animate on DRS (fwDelta=${res.fwDelta})`);
  });

  add('T1-F4-02', 'F4', 'Closing DRS (braking / exiting zone) returns wing flaps to closed', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'off', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P;
      P.drs = true; P.drsOpen = 1; P.sync(G, 0.5);
      const openFw = (P.o.fwFlaps || []).map(f => f.rotation.z);
      G.keys.up = false; G.keys.down = true;
      for (let k = 0; k < 55; k++) { G.update(1 / 60); }
      const closedFw = (P.o.fwFlaps || []).map(f => f.rotation.z);
      return {
        drs: P.drs,
        drsOpen: P.drsOpen,
        flapRot: P.o.flap ? P.o.flap.rotation.z : 99,
        fwMax: closedFw.length ? Math.max(...closedFw.map(Math.abs)) : 99,
        openFw
      };
    })()`);
    assertEqual(res.drs, false, 'P.drs should be false after braking');
    assert(res.drsOpen < 0.05, `P.drsOpen did not decay: ${res.drsOpen}`);
    assert(Math.abs(res.flapRot) < 0.03, `Rear flap did not return to closed pose: ${res.flapRot}`);
    assert(res.fwMax < 0.02, `Front wing flaps did not return to closed pose: ${res.fwMax}`);
  });

  add('T1-F4-03', 'F4', 'Manual ERS boost (Space) animates front/rear wing elements', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', ea: 'off' });
    await page.eval(`(() => {
      const P = G.P; P.ers = 100; P.spd = 250;
      P.vx = Math.cos(P.a) * 250; P.vy = Math.sin(P.a) * 250;
    })()`);
    const before = await page.eval(`({
      flap: G.P.o.flap ? G.P.o.flap.rotation.z : 0,
      fw: (G.P.o.fwFlaps || []).map(f => f.rotation.z)
    })`);
    await page.dispatchKey('Space', true);
    await page.dispatchKey('KeyW', true);
    await page.stepSim(0.5);
    const after = await page.eval(`(() => ({
      ersOn: G.P.ersOn,
      ers: G.P.ers,
      flap: G.P.o.flap ? G.P.o.flap.rotation.z : 0,
      fw: (G.P.o.fwFlaps || []).map(f => f.rotation.z)
    }))()`);
    await page.dispatchKey('Space', false);
    await page.dispatchKey('KeyW', false);
    assert(after.ersOn && after.ers < 100, `ERS boost did not activate/drain: ${JSON.stringify(after)}`);
    const flapDelta = Math.abs(after.flap - before.flap);
    const fwDelta = after.fw.length ? Math.max(...after.fw.map((v, i) => Math.abs(v - before.fw[i]))) : 0;
    assert(flapDelta > 0.04 || fwDelta > 0.04,
      `Wings did not visibly animate on ERS boost (flapDelta=${flapDelta}, fwDelta=${fwDelta})`);
  });

  add('T1-F4-04', 'F4', 'Auto-ERS (sel.ea=on) triggers wing animation on straight', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', ea: 'on', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, dz = T.dz[0];
      const idx = (dz[0] + 4) % T.N, p = T.at(idx, 0);
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260; P.spd = 260; P.ers = 90;
      const baseFlap = P.o.flap ? P.o.flap.rotation.z : 0;
      const baseFw = (P.o.fwFlaps || []).map(f => f.rotation.z);
      G.keys.up = true;
      for (let k = 0; k < 35; k++) G.update(1 / 60);
      G.keys.up = false;
      const fwDelta = (P.o.fwFlaps || []).length ? Math.max(...P.o.fwFlaps.map((f, i) => Math.abs(f.rotation.z - baseFw[i]))) : 0;
      const flapDelta = Math.abs((P.o.flap ? P.o.flap.rotation.z : 0) - baseFlap);
      return { ersOn: P.ersOn, eAs: P.eAs, flapDelta, fwDelta };
    })()`);
    assert(res.ersOn && res.eAs, `Auto-ERS did not engage on straight: ${JSON.stringify(res)}`);
    assert(res.flapDelta > 0.04 || res.fwDelta > 0.04, `Auto-ERS did not animate wings: ${JSON.stringify(res)}`);
  });

  add('T1-F4-05', 'F4', 'AI cars also animate DRS/ERS wings during overtakes', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const T = G.T, dz = T.dz[0], idx = (dz[0] + 6) % T.N;
      const ai1 = G.cars.find(c => !c.isP);
      const ai2 = G.cars.find(c => !c.isP && c !== ai1);
      const p1 = T.at(idx, 0), p2 = T.at((idx + 3) % T.N, 0);
      Object.assign(ai1, { lap: 1, idx, pidx: idx, x: p1.x, y: p1.z, a: T.h[idx], vx: Math.cos(T.h[idx]) * 310, vy: Math.sin(T.h[idx]) * 310, spd: 310, ers: 90 });
      Object.assign(ai2, { lap: 1, idx: (idx + 3) % T.N, pidx: (idx + 3) % T.N, x: p2.x, y: p2.z, a: T.h[(idx + 3) % T.N], vx: Math.cos(T.h[idx]) * 300, vy: Math.sin(T.h[idx]) * 300, spd: 300 });
      const bFlap = ai1.o.flap ? ai1.o.flap.rotation.z : 0;
      const bFw = (ai1.o.fwFlaps || []).map(f => f.rotation.z);
      for (let k = 0; k < 30; k++) G.update(1 / 60);
      const aFlap = ai1.o.flap ? ai1.o.flap.rotation.z : 0;
      const fwDelta = (ai1.o.fwFlaps || []).length ? Math.max(...ai1.o.fwFlaps.map((f, i) => Math.abs(f.rotation.z - bFw[i]))) : 0;
      return { drs: ai1.drs, ersOn: ai1.ersOn, flapDelta: Math.abs(aFlap - bFlap), fwDelta };
    })()`);
    assert(res.drs || res.ersOn, `AI failed to activate DRS or ERS on straight: ${JSON.stringify(res)}`);
    assert(res.flapDelta > 0.04 || res.fwDelta > 0.04, `AI wing flaps did not animate: ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F5: Realistic Car Fire, Spark & Smoke VFX (5 tests)
  // =========================================================================
  add('T1-F5-01', 'F5', 'Parts supports per-particle color, alpha fade, drag & bounce', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const sp = G.sparks, sm = G.smoke;
      const spHasCol = !!(sp && sp.m && sp.m.geometry && sp.m.geometry.attributes.color && sp.m.material && sp.m.material.vertexColors);
      const smHasCol = !!(sm && sm.m && sm.m.geometry && sm.m.geometry.attributes.color && sm.m.material && sm.m.material.vertexColors);
      const hasFirePool = !!(G.fire || G.flames || G.backfire);
      let emitSupportsColor = false;
      if (sp && typeof sp.emit === 'function' && spHasCol) {
        sp.emit(0, 1, 0, 10, -20, 0, 0.5, 0x38b6ff, 1.5);
        const colArr = sp.m.geometry.attributes.color.array;
        const idx = ((sp.i - 1 + sp.n) % sp.n) * 3;
        emitSupportsColor = colArr[idx + 2] > 0.8 && colArr[idx] < 0.4;
      }
      return { spHasCol, smHasCol, hasFirePool, emitSupportsColor };
    })()`);
    assert(res.spHasCol && res.smHasCol, `Parts missing per-particle vertexColors/color buffer: ${JSON.stringify(res)}`);
    assert(res.emitSupportsColor, 'Parts.emit does not write per-particle color argument to color attribute');
    assert(res.hasFirePool, 'Game missing dedicated fire/flame particle pool (G.fire / G.flames)');
  });

  add('T1-F5-02', 'F5', 'Heavy braking at high speed emits dynamic tyre smoke & brake glow', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      G.smoke.t.fill(0);
      P.vx = Math.cos(P.a) * 310; P.vy = Math.sin(P.a) * 310; P.spd = 310;
      G.keys.down = true;
      for (let k = 0; k < 35; k++) { G.update(1 / 60); G.frame(1 / 60, 1); }
      G.keys.down = false;
      let activeSmoke = 0;
      for (let k = 0; k < G.smoke.t.length; k++) if (G.smoke.t[k] > 0) activeSmoke++;
      const bdHex = P.o.bd && P.o.bd[0] ? P.o.bd[0].color.getHex() : 0x221008;
      return { activeSmoke, bdHex };
    })()`);
    assert(res.activeSmoke >= 1, `Expected active tyre smoke during heavy braking, got ${res.activeSmoke}`);
    assert(res.bdHex !== 0x221008, `Brake disc failed to glow hot under heavy braking (hex=0x${res.bdHex.toString(16)})`);
  });

  add('T1-F5-03', 'F5', 'Crest compression / kerb scraping emits bouncing sparks', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.spa, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T;
      G.sparks.t.fill(0);
      // Place car on kerb edge at high speed
      const idx = 20, p = T.at(idx, T.hw + 3);
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
      P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260; P.spd = 260;
      G.keys.up = true;
      for (let k = 0; k < 30; k++) { G.update(1 / 60); }
      G.keys.up = false;
      let activeSparks = 0;
      for (let k = 0; k < G.sparks.t.length; k++) if (G.sparks.t[k] > 0) activeSparks++;
      const hasBounceOpt = !!(G.sparks.bounce || (G.sparks.opts && G.sparks.opts.bounce));
      return { activeSparks, hasBounceOpt };
    })()`);
    assert(res.activeSparks >= 3, `Expected >=3 active sparks during kerb scrape, got ${res.activeSparks}`);
    assert(res.hasBounceOpt, 'G.sparks missing ground bounce support for realistic bouncing sparks');
  });

  add('T1-F5-04', 'F5', 'Downshift / ERS overrun emits realistic exhaust backfire flame', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      const firePool = G.fire || G.flames || G.backfire;
      if (!firePool) return { ok: false, reason: 'No dedicated G.fire/G.flames/G.backfire pool' };
      firePool.t.fill(0);
      G.lastGear = 6;
      P.gear = 4;
      P.vx = Math.cos(P.a) * 165; P.vy = Math.sin(P.a) * 165; P.spd = 165;
      G.keys.down = true;
      for (let k = 0; k < 10; k++) G.update(1 / 60);
      G.keys.down = false;
      let activeFire = 0;
      for (let k = 0; k < firePool.t.length; k++) if (firePool.t[k] > 0) activeFire++;
      return { ok: true, activeFire };
    })()`);
    assert(res.ok, res.reason);
    assert(res.activeFire >= 1, `Expected active exhaust backfire flame particles on downshift, got ${res.activeFire}`);
  });

  add('T1-F5-05', 'F5', 'Severe engine/car damage emits continuous dark smoke / fire', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      G.smoke.t.fill(0);
      if (G.fire) G.fire.t.fill(0);
      P.dmg = 0.85; P.dmgParts.engine = 0.85;
      P.vx = Math.cos(P.a) * 180; P.vy = Math.sin(P.a) * 180; P.spd = 180;
      for (let k = 0; k < 30; k++) G.update(1 / 60);
      let smokeAct = 0, fireAct = 0;
      for (let k = 0; k < G.smoke.t.length; k++) if (G.smoke.t[k] > 0) smokeAct++;
      const fp = G.fire || G.flames;
      if (fp) for (let k = 0; k < fp.t.length; k++) if (fp.t[k] > 0) fireAct++;
      return { ok: true, smokeAct, fireAct };
    })()`);
    assert(res.ok, res.reason);
    assert(res.smokeAct + res.fireAct >= 2, `Severe engine damage emitted insufficient smoke/fire (${JSON.stringify(res)})`);
    assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
  });

  // =========================================================================
  // F6: Cleaner Tarmac Rendering (5 tests)
  // =========================================================================
  add('T1-F6-01', 'F6', 'Asphalt texture TX.a tiles seamlessly without edge seam', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const res = await page.eval(`(() => {
      mkTX();
      const cv = TX.a && TX.a.image;
      if (!cv || !cv.getContext) return { ok: false, reason: 'TX.a canvas missing' };
      const ctx2 = cv.getContext('2d'), w = cv.width, h = cv.height;
      const top = ctx2.getImageData(0, 0, w, 1).data;
      const bot = ctx2.getImageData(0, h - 1, w, 1).data;
      const left = ctx2.getImageData(0, 0, 1, h).data;
      const right = ctx2.getImageData(w - 1, 0, 1, h).data;
      const lum = (d, i) => (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
      let vDelta = 0, hDelta = 0;
      for (let x = 0; x < w; x++) vDelta += Math.abs(lum(top, x * 4) - lum(bot, x * 4));
      for (let y = 0; y < h; y++) hDelta += Math.abs(lum(left, y * 4) - lum(right, y * 4));
      return { ok: true, meanVDelta: vDelta / w, meanHDelta: hDelta / h, w, h };
    })()`);
    assert(res.ok, res.reason);
    assert(res.meanVDelta < 4 / 255, `TX.a top/bottom seam too strong: ${(res.meanVDelta * 255).toFixed(2)}/255`);
    assert(res.meanHDelta < 4 / 255, `TX.a left/right seam too strong: ${(res.meanHDelta * 255).toFixed(2)}/255`);
  });

  add('T1-F6-02', 'F6', 'Road tarmac mesh eliminates 300u/240u periodic color banding', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    for (const id of ['sepang', 'marina']) {
      await startCleanSession(page, { trackIdx: TRACK_INDEX[id], sess: 'practice' });
      const res = await page.eval(`(() => {
        const T = G.T, N = T.N;
        const road = G.root.children.find(m => m.isMesh && m.geometry && m.geometry.attributes.color && m.geometry.attributes.position.count === N * 4 && m.material && m.material.map === TX.a);
        if (!road) {
          // Also check shared-vertex strip if vertex count differs
          const cands = G.root.children.filter(m => m.isMesh && m.geometry && m.geometry.attributes.color && m.material && m.material.map === TX.a);
          if (!cands.length) return { ok: false, reason: 'Road tarmac mesh not found' };
          const col = cands[0].geometry.attributes.color.array;
          let maxStep = 0;
          for (let i = 0; i < col.length - 6; i += 3) {
            const d = Math.max(Math.abs(col[i] - col[i + 3]), Math.abs(col[i + 1] - col[i + 4]), Math.abs(col[i + 2] - col[i + 5]));
            if (d > maxStep) maxStep = d;
          }
          return { ok: true, maxStep };
        }
        const col = road.geometry.attributes.color.array;
        let maxStep = 0;
        for (let k = 0; k < N - 1; k++) {
          const a = k * 12, b = (k + 1) * 12;
          const d = Math.max(Math.abs(col[a] - col[b]), Math.abs(col[a + 1] - col[b + 1]), Math.abs(col[a + 2] - col[b + 2]));
          if (d > maxStep) maxStep = d;
        }
        return { ok: true, maxStep };
      })()`);
      assert(res.ok, `${id}: ${res.reason}`);
      assert(res.maxStep < 0.015, `${id} tarmac still shows periodic RGB color banding step=${res.maxStep.toFixed(4)}`);
    }
  });

  add('T1-F6-03', 'F6', 'Track.strip() produces smooth shared vertex normals', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.spa, sess: 'practice' });
    const res = await page.eval(`(() => {
      const T = G.T, N = T.N;
      const g = T.strip(-10, 0, 10, 0, 0x484d55);
      const pos = g.attributes.position, nrm = g.attributes.normal;
      if (!pos || !nrm) return { ok: false, reason: 'Missing position/normal attributes' };
      // If shared indexed vertices: count < N * 4; if unshared quads, check normal continuity at boundary vertices
      if (pos.count <= N * 2 + 4) {
        return { ok: true, sharedVertices: true, minDot: 1.0 };
      }
      let minDot = 1.0;
      for (let k = 0; k < N - 1; k++) {
        // Vertex 2 and 3 of segment k meet vertex 1 and 0 of segment k+1
        const a1 = k * 4 + 3, b1 = (k + 1) * 4 + 0;
        const dot = nrm.getX(a1) * nrm.getX(b1) + nrm.getY(a1) * nrm.getY(b1) + nrm.getZ(a1) * nrm.getZ(b1);
        if (dot < minDot) minDot = dot;
      }
      return { ok: true, sharedVertices: false, minDot, count: pos.count, N };
    })()`);
    assert(res.ok, res.reason);
    assert(res.sharedVertices || res.minDot > 0.998,
      `Track.strip() produces faceted unshared normals across elevation changes (minDot=${res.minDot}, shared=${res.sharedVertices})`);
  });

  add('T1-F6-04', 'F6', 'Track boundary lines & kerbs remain crisp against cleaner tarmac', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      let whiteLines = 0, kerbMeshes = 0;
      let tarmacLum = 0.3;
      G.root.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const mn = (o.material && o.material.name) || '';
        if (/Kerb/i.test(o.name || '') || /Trk_Kerb/i.test(mn)) kerbMeshes++;
        if (o.material && o.material.map === TX.a && o.geometry.attributes.color) {
          const c = o.geometry.attributes.color.array;
          tarmacLum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
        }
        if (o.geometry.attributes.color && o.geometry.attributes.color.count >= 12) {
          const c = o.geometry.attributes.color.array;
          if (c[0] > 0.85 && c[1] > 0.85 && c[2] > 0.85) whiteLines++;
        }
      });
      return { whiteLines, kerbMeshes, tarmacLum };
    })()`);
    assert(res.whiteLines >= 2, `Expected >=2 white boundary strip meshes, got ${res.whiteLines}`);
    assert(res.kerbMeshes >= 1, `Expected kerb meshes intact, got ${res.kerbMeshes}`);
    assert(0.95 - res.tarmacLum > 0.35, `Insufficient tarmac-to-boundary contrast (tarmacLum=${res.tarmacLum})`);
  });

  add('T1-F6-05', 'F6', 'WebGL rendered straightaway frame shows low mid-track grid variance', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, p = T.at(2, 0);
      P.idx = 2; P.x = p.x; P.y = p.z; P.a = T.h[2]; P.ey = p.y;
      P.rx = P.x; P.ry = P.y; P.ra = P.a; P.rey = P.ey;
      G.cam.a = P.a; G.view = 1;
      G.frame(1 / 60, 1);
      G.r.render(G.scene, G.camera);
      const gl = G.r.getContext();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const sx = Math.floor(w * 0.35), sw = Math.floor(w * 0.3), sy = Math.floor(h * 0.18), sh = Math.floor(h * 0.2);
      const px = new Uint8Array(sw * sh * 4);
      gl.readPixels(sx, sy, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0, sumSq = 0, n = sw * sh;
      for (let i = 0; i < px.length; i += 4) {
        const l = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
        sum += l; sumSq += l * l;
      }
      const mean = sum / n, std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
      return { w, h, mean, std };
    })()`);
    assert(res.w > 0 && res.h > 0 && res.mean > 0.01, `Blank WebGL frame: ${JSON.stringify(res)}`);
    assert(res.std < 0.25, `Excessive mid-track grid variance in rendered tarmac (std=${res.std.toFixed(3)})`);
    assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
  });

  // =========================================================================
  // F7: Realistic Collision & Spinout Physics (5 tests)
  // =========================================================================
  add('T1-F7-01', 'F7', 'Angled car-to-car side impact induces angular spinout velocity', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      const initA = P.a;
      const nx = -Math.sin(P.a), ny = Math.cos(P.a);
      P.vx = Math.cos(P.a) * 260; P.vy = Math.sin(P.a) * 260; P.spd = 260;
      ai.x = P.x + nx * 12 + Math.cos(P.a) * 8;
      ai.y = P.y + ny * 12 + Math.sin(P.a) * 8;
      ai.a = P.a - 0.35;
      ai.vx = Math.cos(P.a) * 260 - nx * 160;
      ai.vy = Math.sin(P.a) * 260 - ny * 160;
      let maxSpin = 0;
      for (let k = 0; k < 30; k++) {
        G.update(1 / 60);
        if (P.spinVel != null) maxSpin = Math.max(maxSpin, Math.abs(P.spinVel));
      }
      return { hasSpinVel: typeof P.spinVel === 'number', maxSpin, yawDelta: Math.abs(angd(P.a, initA)) };
    })()`);
    assert(res.hasSpinVel, 'Car missing documented spinVel angular spinout state');
    assert(res.maxSpin > 0.5 || res.yawDelta > 0.25, `Side impact failed to induce spinout: ${JSON.stringify(res)}`);
  });

  add('T1-F7-02', 'F7', 'Rear-quarter PIT-maneuver impact spins target AI car', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      const initAiA = ai.a;
      const fx = Math.cos(ai.a), fy = Math.sin(ai.a), rx = -fy, ry = fx;
      ai.vx = fx * 220; ai.vy = fy * 220; ai.spd = 220;
      // Place P hitting AI rear-quarter with lateral closing speed
      P.x = ai.x - fx * 12 + rx * 10;
      P.y = ai.y - fy * 12 + ry * 10;
      P.a = ai.a + 0.4;
      P.vx = fx * 280 - rx * 130;
      P.vy = fy * 280 - ry * 130;
      let maxAiSpin = 0;
      for (let k = 0; k < 30; k++) {
        G.update(1 / 60);
        if (ai.spinVel != null) maxAiSpin = Math.max(maxAiSpin, Math.abs(ai.spinVel));
      }
      return { hasSpinVel: typeof ai.spinVel === 'number', maxAiSpin, aiYawDelta: Math.abs(angd(ai.a, initAiA)) };
    })()`);
    assert(res.hasSpinVel, 'AI car missing spinVel property');
    assert(res.maxAiSpin > 0.5 || res.aiYawDelta > 0.2, `PIT-maneuver failed to spin target AI: ${JSON.stringify(res)}`);
  });

  add('T1-F7-03', 'F7', 'Glancing barrier scrape preserves forward momentum without instant spinout', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, idx = 10, bw = T.bwAt(idx, 1);
      const p = T.at(idx, bw + 1);
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z; P.a = T.h[idx];
      const fx = Math.cos(P.a), fy = Math.sin(P.a), nx = -T.ty[idx], ny = T.tx[idx];
      P.vx = fx * 250 + nx * 24; P.vy = fy * 250 + ny * 24; P.spd = 251;
      for (let k = 0; k < 18; k++) G.update(1 / 60);
      return { spd: P.spd, spinVel: P.spinVel };
    })()`);
    assert(typeof res.spinVel === 'number', 'P.spinVel missing');
    assert(res.spd > 150, `Glancing wall scrape killed too much forward speed (${res.spd})`);
    assert(Math.abs(res.spinVel) < 0.35, `Glancing wall scrape caused excessive spinout (${res.spinVel})`);
  });

  add('T1-F7-04', 'F7', 'Head-on high-speed barrier crash triggers severe rebound + deceleration', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice', audioProbe: false });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, idx = 10, bw = T.bwAt(idx, 1);
      const p = T.at(idx, bw + 4);
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z;
      const nx = -T.ty[idx], ny = T.tx[idx];
      P.a = Math.atan2(ny, nx);
      P.vx = nx * 220; P.vy = ny * 220; P.spd = 220;
      for (let k = 0; k < 18; k++) G.update(1 / 60);
      return { spd: P.spd, dmg: P.dmg };
    })()`);
    assert(res.spd < 132, `Head-on crash did not drop speed >40% (spd=${res.spd})`);
    assert(res.dmg > 0.25, `Head-on crash caused insufficient damage (dmg=${res.dmg})`);
  });

  add('T1-F7-05', 'F7', 'Spinout damping recovers car control cleanly after spin', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (typeof P.spinVel !== 'number') return { ok: false, reason: 'P.spinVel missing' };
      P.vx = Math.cos(P.a) * 200; P.vy = Math.sin(P.a) * 200; P.spd = 200;
      P.spinVel = 4.0;
      for (let k = 0; k < 180; k++) G.update(1 / 60);
      const finite = [P.x, P.y, P.a, P.vx, P.vy, P.spinVel].every(Number.isFinite);
      return { ok: true, finite, spinVel: P.spinVel };
    })()`);
    assert(res.ok, res.reason);
    assert(res.finite, 'Non-finite physics state after spinout recovery');
    assert(Math.abs(res.spinVel) < 0.25, `Spinout velocity did not damp toward 0 (spinVel=${res.spinVel})`);
  });

  // =========================================================================
  // F8: Per-Part Structural Damage & Wheel Loss (5 tests)
  // =========================================================================
  add('T1-F8-01', 'F8', 'Car.dmgParts tracks all required structural subsystems', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const dp = await page.eval(`G.P.dmgParts`);
    assert(dp && typeof dp === 'object', 'G.P.dmgParts missing');
    for (const k of ['frontWing', 'rearWing', 'nose', 'sidepodL', 'sidepodR', 'floor', 'engine']) {
      assertEqual(dp[k], 0, `dmgParts.${k} initial`);
    }
    assert(Array.isArray(dp.wheels) && dp.wheels.length === 4, 'dmgParts.wheels must be length-4 array');
    assert(dp.wheels.every((v) => v === 0), `dmgParts.wheels initial should be all 0: ${dp.wheels}`);
  });

  add('T1-F8-02', 'F8', 'Frontal impact damages frontWing & nose and degrades downforce', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T, idx = 10, bw = T.bwAt(idx, 1), p = T.at(idx, bw + 4);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z;
      const nx = -T.ty[idx], ny = T.tx[idx];
      P.a = Math.atan2(ny, nx); P.vx = nx * 180; P.vy = ny * 180; P.spd = 180;
      G.update(1 / 60); G.update(1 / 60); P.sync(G, 0.1);
      return {
        ok: true,
        fw: P.dmgParts.frontWing,
        nose: P.dmgParts.nose,
        rw: P.dmgParts.rearWing,
        fwObjVisible: P.o.fw ? P.o.fw.visible : null,
        fwScale: P.o.fw ? [P.o.fw.scale.x, P.o.fw.scale.y, P.o.fw.scale.z] : null
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.fw > 0.2 || res.nose > 0.2, `Frontal impact failed to damage frontWing/nose: ${JSON.stringify(res)}`);
    assertEqual(res.rw, 0, 'Frontal impact unexpectedly damaged rearWing');
  });

  add('T1-F8-03', 'F8', 'Rear impact damages rearWing / engine independently of front', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      const fx = Math.cos(P.a), fy = Math.sin(P.a);
      P.vx = fx * 80; P.vy = fy * 80; P.spd = 80;
      ai.x = P.x - fx * 14; ai.y = P.y - fy * 14; ai.a = P.a;
      ai.vx = fx * 260; ai.vy = fy * 260; ai.spd = 260;
      for (let k = 0; k < 6; k++) G.update(1 / 60);
      P.sync(G, 0.1);
      return {
        ok: true,
        rearWing: P.dmgParts.rearWing,
        engine: P.dmgParts.engine,
        frontWing: P.dmgParts.frontWing
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.rearWing > 0.15 || res.engine > 0.1, `Rear impact failed to damage rearWing/engine: ${JSON.stringify(res)}`);
    assert(res.frontWing <= 0.05, `Rear impact unexpectedly damaged frontWing (${res.frontWing})`);
  });

  add('T1-F8-04', 'F8', 'Lateral impact damages matching sidepodL or sidepodR', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P, ai = G.cars.find(c => !c.isP);
      if (!P.dmgParts) return { ok: false, reason: 'P.dmgParts missing' };
      const fx = Math.cos(P.a), fy = Math.sin(P.a), rx = -fy, ry = fx;
      P.vx = fx * 150; P.vy = fy * 150;
      // Place AI on negative lateral side (-rx, -ry) moving into P
      ai.x = P.x - rx * 14; ai.y = P.y - ry * 14;
      ai.vx = fx * 150 + rx * 140; ai.vy = fy * 150 + ry * 140;
      for (let k = 0; k < 6; k++) G.update(1 / 60);
      return {
        ok: true,
        sidepodL: P.dmgParts.sidepodL,
        sidepodR: P.dmgParts.sidepodR
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.sidepodL !== res.sidepodR && Math.max(res.sidepodL, res.sidepodR) > 0.1,
      `Lateral impact did not damage matching sidepod asymmetrically: ${JSON.stringify(res)}`);
  });

  add('T1-F8-05', 'F8', 'Extreme corner impact detaches a wheel with limp handling', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monaco, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P, T = G.T;
      if (!P.dmgParts || !P.tyres) return { ok: false, reason: 'P.dmgParts or P.tyres missing' };
      const idx = 10, bw = T.bwAt(idx, -1), p = T.at(idx, -bw - 3);
      for (let hit = 0; hit < 3; hit++) {
        P.idx = idx; P.pidx = idx; P.x = p.x; P.y = p.z;
        const nx = T.ty[idx], ny = -T.tx[idx];
        P.a = T.h[idx] - 0.55;
        P.vx = nx * 240 + Math.cos(T.h[idx]) * 180;
        P.vy = ny * 240 + Math.sin(T.h[idx]) * 180;
        G.update(1 / 60); G.update(1 / 60);
      }
      P.sync(G, 0.1);
      const lostIdx = P.dmgParts.wheels.findIndex((w, i) => w >= 0.9 || (P.tyres[i] && P.tyres[i].attached === false));
      return {
        ok: true,
        lostIdx,
        wheelsDmg: P.dmgParts.wheels,
        wheelsVis: P.o.wheels ? P.o.wheels.map(w => w.visible) : null,
        attached: P.tyres.map(t => t.attached)
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.lostIdx >= 0, `Extreme corner impact did not detach any wheel: ${JSON.stringify(res)}`);
    assertEqual(res.wheelsVis[res.lostIdx], false, `Detached wheel[${res.lostIdx}] still visible`);
  });

  // =========================================================================
  // F9: AI Damage & Pit-Lane Repairs (5 tests)
  // =========================================================================
  add('T1-F9-01', 'F9', 'Damaged AI car exhibits reduced pace & visual part damage', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.monza, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ais = G.cars.filter(c => !c.isP);
      const clean = ais[0], dmg = ais[1];
      if (!dmg.dmgParts) return { ok: false, reason: 'AI dmgParts missing' };
      const T = G.T, idx = (T.dz[0][0] + 4) % T.N, p = T.at(idx, 0);
      for (const c of [clean, dmg]) {
        c.lap = 1; c.idx = idx; c.pidx = idx; c.x = p.x; c.y = p.z; c.a = T.h[idx];
        c.vx = Math.cos(c.a) * 200; c.vy = Math.sin(c.a) * 200; c.spd = 200;
      }
      dmg.dmgParts.frontWing = 0.75; dmg.dmgParts.engine = 0.4; dmg.dmg = 0.6;
      for (let k = 0; k < 120; k++) { G.ctrlAI(clean, 1/60); clean.update(1/60, G); G.ctrlAI(dmg, 1/60); dmg.update(1/60, G); }
      dmg.sync(G, 0.1);
      return {
        ok: true,
        cleanSpd: clean.spd,
        dmgSpd: dmg.spd,
        fwScaleZ: dmg.o.fw ? dmg.o.fw.scale.z : 1,
        fwVis: dmg.o.fw ? dmg.o.fw.visible : true
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.dmgSpd <= res.cleanSpd * 0.95, `Damaged AI pace not reduced >=5% (clean=${res.cleanSpd.toFixed(1)}, dmg=${res.dmgSpd.toFixed(1)})`);
    assert(!res.fwVis || res.fwScaleZ < 0.9, `Damaged AI front wing mesh shows no visual damage`);
  });

  add('T1-F9-02', 'F9', 'Damaged AI car triggers pit entry (pitS = 1) before pit window', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      if (!ai.dmgParts) return { ok: false, reason: 'AI dmgParts missing' };
      const idx = (N - T.pe - 18) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx]) * 180, vy: Math.sin(T.h[idx]) * 180, spd: 180 });
      ai.dmg = 0.45; ai.dmgParts.frontWing = 0.6;
      let sawPitS1 = false, sawInPit = false;
      for (let k = 0; k < 180; k++) {
        G.update(1 / 60);
        if (ai.pitS === 1) sawPitS1 = true;
        if (ai.inPit || ai.pitS === 2) { sawInPit = true; break; }
      }
      return { ok: true, sawPitS1, sawInPit, pitS: ai.pitS, inPit: ai.inPit };
    })()`);
    assert(res.ok, res.reason);
    assert(res.sawPitS1 && res.sawInPit, `Damaged AI failed to enter pit lane: ${JSON.stringify(res)}`);
  });

  add('T1-F9-03', 'F9', 'AI car reaches team pit box and enters service (pitS = 3)', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      const idx = (N - T.pe - 15) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx]) * 160, vy: Math.sin(T.h[idx]) * 160, spd: 160, dmg: 0.5 });
      if (ai.dmgParts) ai.dmgParts.frontWing = 0.6;
      let reachedBox = false, crewVisible = false;
      for (let k = 0; k < 1200; k++) {
        G.update(1 / 60);
        if (ai.pitS === 3 && ai.hold) {
          reachedBox = true;
          const R = G.crews && G.crews.get(ai);
          if (R && R.g && R.g.visible) crewVisible = true;
          break;
        }
      }
      return { reachedBox, crewVisible, pitS: ai.pitS, hold: ai.hold };
    })()`);
    assert(res.reachedBox && res.crewVisible, `AI did not enter pit service with visible crew: ${JSON.stringify(res)}`);
  });

  add('T1-F9-04', 'F9', 'Pit service repairs all AI dmgParts, detached wheels & dmg', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      if (!ai.dmgParts || !ai.tyres) return { ok: false, reason: 'AI dmgParts or tyres missing' };
      const idx = (N - T.pe - 14) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx]) * 160, vy: Math.sin(T.h[idx]) * 160, spd: 160, dmg: 0.7 });
      ai.dmgParts.frontWing = 0.8; ai.dmgParts.rearWing = 0.6; ai.dmgParts.sidepodL = 0.5;
      ai.dmgParts.wheels[0] = 1; ai.tyres[0].attached = false;
      if (ai.o.wheels && ai.o.wheels[0]) ai.o.wheels[0].visible = false;
      let repaired = false;
      for (let k = 0; k < 1400; k++) {
        G.update(1 / 60);
        if (ai.pitS === 4) { repaired = true; break; }
      }
      return {
        ok: true,
        repaired,
        dmg: ai.dmg,
        dmgParts: ai.dmgParts,
        attached: ai.tyres.map(t => t.attached),
        wheelsVis: ai.o.wheels ? ai.o.wheels.map(w => w.visible) : []
      };
    })()`);
    assert(res.ok, res.reason);
    assert(res.repaired, 'AI did not complete pit service to pitS=4');
    assertEqual(res.dmg, 0, 'AI dmg after pit repair');
    assertEqual(res.dmgParts.frontWing, 0, 'AI frontWing after repair');
    assertEqual(res.dmgParts.rearWing, 0, 'AI rearWing after repair');
    assertEqual(res.dmgParts.wheels[0], 0, 'AI wheel[0] dmg after repair');
    assert(res.attached.every(Boolean) && res.wheelsVis.every(Boolean), `AI wheels not fully restored: ${JSON.stringify(res)}`);
  });

  add('T1-F9-05', 'F9', 'Repaired AI safely exits pit lane & resumes full race pace', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const res = await page.eval(`(() => {
      const ai = G.cars.find(c => !c.isP), T = G.T, N = T.N;
      const idx = (N - T.pe - 14) % N, p = T.at(idx, 0);
      Object.assign(ai, { lap: 1, maxLap: 1, idx, pidx: idx, x: p.x, y: p.z, a: T.h[idx], vx: Math.cos(T.h[idx]) * 160, vy: Math.sin(T.h[idx]) * 160, spd: 160, dmg: 0.6 });
      let exited = false, maxOutSpd = 0;
      for (let k = 0; k < 2000; k++) {
        G.update(1 / 60);
        if (ai.pits >= 1 && ai.pitS === 0 && !ai.inPit) {
          exited = true;
          maxOutSpd = Math.max(maxOutSpd, ai.spd);
          if (maxOutSpd > 160) break;
        }
      }
      return { exited, pitS: ai.pitS, inPit: ai.inPit, pits: ai.pits, maxOutSpd };
    })()`);
    assert(res.exited && res.pits >= 1 && res.maxOutSpd > 150, `AI failed to exit pit cleanly at race pace: ${JSON.stringify(res)}`);
  });

  // =========================================================================
  // F10: Tyre Condition, Temps & Grip Coupling (5 tests)
  // =========================================================================
  add('T1-F10-01', 'F10', 'Car.tyres exposes per-wheel wear, surface/core temps & brake temps', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => ({
      tyres: G.P.tyres,
      puTemp: G.P.puTemp
    }))()`);
    assert(Array.isArray(res.tyres) && res.tyres.length === 4, 'G.P.tyres must be length-4 array');
    for (let i = 0; i < 4; i++) {
      const t = res.tyres[i];
      for (const k of ['wear', 'temp', 'coreTemp', 'brakeTemp']) {
        assert(typeof t[k] === 'number' && Number.isFinite(t[k]), `tyres[${i}].${k} invalid: ${t[k]}`);
      }
      assertEqual(t.attached, true, `tyres[${i}].attached initial`);
    }
    assert(typeof res.puTemp === 'number' && Number.isFinite(res.puTemp), `P.puTemp invalid: ${res.puTemp}`);
  });

  add('T1-F10-02', 'F10', 'Driving & cornering heats tyres from cold toward operating window', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice', tire: 'S' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const initTemps = P.tyres.map(t => t.temp);
      const initCores = P.tyres.map(t => t.coreTemp);
      G.keys.up = true;
      for (let k = 0; k < 600; k++) {
        G.keys.left = (k % 80) < 40;
        G.keys.right = (k % 80) >= 40;
        G.update(1 / 60);
      }
      G.keys.up = G.keys.left = G.keys.right = false;
      return {
        ok: true,
        initTemps,
        afterTemps: P.tyres.map(t => t.temp),
        initCores,
        afterCores: P.tyres.map(t => t.coreTemp)
      };
    })()`);
    assert(res.ok, res.reason);
    const maxTempRise = Math.max(...res.afterTemps.map((v, i) => v - res.initTemps[i]));
    const maxCoreRise = Math.max(...res.afterCores.map((v, i) => v - res.initCores[i]));
    assert(maxTempRise > 10, `Tyre surface temp rose only ${maxTempRise.toFixed(1)}°C`);
    assert(maxCoreRise > 2, `Tyre core temp rose only ${maxCoreRise.toFixed(1)}°C`);
  });

  add('T1-F10-03', 'F10', 'Heavy braking spikes brakeTemp which cools on straight', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const initBrake = P.tyres[0].brakeTemp;
      P.vx = Math.cos(P.a) * 320; P.vy = Math.sin(P.a) * 320; P.spd = 320;
      G.keys.down = true;
      for (let k = 0; k < 90; k++) G.update(1 / 60);
      G.keys.down = false;
      const peakBrake = Math.max(...P.tyres.map(t => t.brakeTemp));
      G.keys.up = true;
      for (let k = 0; k < 180; k++) G.update(1 / 60);
      G.keys.up = false;
      const cooledBrake = Math.max(...P.tyres.map(t => t.brakeTemp));
      return { ok: true, initBrake, peakBrake, cooledBrake };
    })()`);
    assert(res.ok, res.reason);
    assert(res.peakBrake - res.initBrake >= 80, `Brake temp did not spike >=80°C: ${JSON.stringify(res)}`);
    assert(res.cooledBrake < res.peakBrake - 10, `Brake temp did not cool on straight: ${JSON.stringify(res)}`);
  });

  add('T1-F10-04', 'F10', 'Tyre temperature & wear measurably alter lateral grip / cornering speed', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      const measureYaw = (temp, wear) => {
        const initA = 0;
        P.a = 0; P.vx = 220; P.vy = 0; P.spd = 220; P.wear = wear; P.warm = 1;
        P.tyres.forEach(t => { t.temp = temp; t.coreTemp = temp; t.wear = wear; });
        G.keys.up = true; G.keys.right = true;
        for (let k = 0; k < 30; k++) G.update(1 / 60);
        G.keys.up = false; G.keys.right = false;
        return Math.abs(angd(P.a, initA));
      };
      const coldYaw = measureYaw(30, 0);
      const optYaw = measureYaw(95, 0);
      const hotWornYaw = measureYaw(135, 0.85);
      return { ok: true, coldYaw, optYaw, hotWornYaw };
    })()`);
    assert(res.ok, res.reason);
    assert(res.optYaw > res.coldYaw * 1.04, `Optimal 95°C grip not measurably higher than cold 30°C: ${JSON.stringify(res)}`);
    assert(res.hotWornYaw < res.optYaw * 0.92, `Worn/overheated grip not >=8% lower than optimal: ${JSON.stringify(res)}`);
  });

  add('T1-F10-05', 'F10', 'Pit tyre swap resets wear to 0 and fits fresh cold compound', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', tire: 'M', skipLights: true });
    const res = await page.eval(`(() => {
      const P = G.P;
      if (!P.tyres) return { ok: false, reason: 'P.tyres missing' };
      P.wear = 0.72;
      P.tyres.forEach(t => { t.wear = 0.72; t.temp = 112; t.coreTemp = 105; });
      G.nextTire = 'S';
      G.pit = { t: 0, wait: 0 };
      G.pitAuto = 2;
      P.inPit = true;
      for (let k = 0; k < 120; k++) G.update(1 / 60);
      return {
        ok: true,
        tire: P.tire,
        wear: P.wear,
        tyres: P.tyres.map(t => ({ wear: t.wear, temp: t.temp, coreTemp: t.coreTemp }))
      };
    })()`);
    assert(res.ok, res.reason);
    assertEqual(res.tire, 'S', 'Compound after pit swap');
    assertEqual(res.wear, 0, 'P.wear after pit swap');
    assert(res.tyres.every((t) => t.wear === 0 && t.temp < 65), `Fresh tyres not reset cleanly: ${JSON.stringify(res.tyres)}`);
  });

  // =========================================================================
  // F11: YouTube-Referenced Audio Overhaul (5 tests)
  // =========================================================================
  add('T1-F11-01', 'F11', 'Audio reference documentation maps LEEtU0os8h4 & LgXjQG01EFg', async (ctx) => {
    const files = [
      path.join(ctx.rootDir, 'src', 'core', 'audio.js'),
      path.join(ctx.rootDir, 'CHANGELOG.md'),
      path.join(ctx.rootDir, 'CONTEXT_SYNC.md')
    ];
    let combined = '';
    for (const f of files) {
      if (fs.existsSync(f)) combined += '\n' + fs.readFileSync(f, 'utf8');
    }
    // Check docs/ folder too if present
    const docsDir = path.join(ctx.rootDir, 'docs');
    if (fs.existsSync(docsDir)) {
      for (const f of walkFiles(docsDir)) {
        if (/\.(md|txt|json)$/i.test(f)) combined += '\n' + fs.readFileSync(f, 'utf8');
      }
    }
    assert(combined.includes('LEEtU0os8h4'), 'Missing documented audio analysis for YouTube ref LEEtU0os8h4');
    assert(combined.includes('LgXjQG01EFg'), 'Missing documented audio analysis for YouTube ref LgXjQG01EFg');
    assert(/idle/i.test(combined) && /shift|upshift|downshift/i.test(combined) && /pass|doppler|crowd/i.test(combined),
      'Audio reference documentation incomplete (missing idle/shift/passing/crowd mappings)');
  });

  add('T1-F11-02', 'F11', 'Sfx initializes cleanly with Web Audio nodes after user gesture', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await page.dismissNews();
      await page.pointerTap('#bSP');
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
      const res = await page.eval(`(() => ({
        state: G.sfx && G.sfx.A ? G.sfx.A.state : null,
        probe: window.__APEX_AUDIO_PROBE__ ? {
          ctxCount: window.__APEX_AUDIO_PROBE__.contexts.length,
          nodes: window.__APEX_AUDIO_PROBE__.nodes
        } : null
      }))()`);
      assertEqual(res.state, 'running', 'AudioContext state');
      assert(res.probe && res.probe.nodes.oscillator >= 3 && res.probe.nodes.gain >= 3,
        `Insufficient Web Audio engine nodes: ${JSON.stringify(res.probe)}`);
      assertEqual(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join('; ')}`);
    } finally {
      await page.close();
    }
  });

  add('T1-F11-03', 'F11', 'Idle, slow & high-speed states modulate engine pitch & timbre', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
      const res = await page.eval(`(() => {
        const sfx = G.sfx, P = window.__APEX_AUDIO_PROBE__;
        const sampleState = (rpm, thr) => {
          const before = P.seq;
          sfx.engine(rpm, thr, 1, false);
          const evs = P.since(before).filter(e => e.param === 'frequency');
          return evs.map(e => e.value).filter(Number.isFinite);
        };
        const idle = sampleState(0.28, 0.0);
        const slow = sampleState(0.45, 0.4);
        const speed = sampleState(0.98, 1.0);
        const maxOf = (a) => a.length ? Math.max(...a) : 0;
        return { idle, slow, speed, maxIdle: maxOf(idle), maxSlow: maxOf(slow), maxSpeed: maxOf(speed) };
      })()`);
      assert(res.idle.length > 0 && res.slow.length > 0 && res.speed.length > 0, 'No AudioParam frequency updates observed');
      assert(res.maxSpeed > res.maxSlow && res.maxSlow > res.maxIdle,
        `Engine frequency did not increase monotonically: idle=${res.maxIdle}, slow=${res.maxSlow}, speed=${res.maxSpeed}`);
    } finally {
      await page.close();
    }
  });

  add('T1-F11-04', 'F11', 'Upshift, downshift & crash trigger distinct audio events', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'practice' });
      const res = await page.eval(`(() => {
        const sfx = G.sfx, P = window.__APEX_AUDIO_PROBE__;
        const cap = (fn) => {
          const i = P.seq;
          fn();
          return P.since(i);
        };
        const up = cap(() => sfx.shift(true));
        const dn = cap(() => sfx.shift(false));
        const cr = cap(() => sfx.crash(0.9, 0.8));
        const hasBurst = (evs) => evs.some(e => e.kind === 'bufStart' || e.kind === 'oscStart');
        return {
          upOk: hasBurst(up),
          dnOk: hasBurst(dn),
          crOk: hasBurst(cr),
          upLen: up.length, dnLen: dn.length, crLen: cr.length
        };
      })()`);
      assert(res.upOk && res.dnOk && res.crOk, `Missing transient audio bursts: ${JSON.stringify(res)}`);
    } finally {
      await page.close();
    }
  });

  add('T1-F11-05', 'F11', 'Passing-car Doppler & trackside/crowd ambience (updatePassing)', async (ctx) => {
    const page = await ctx.browser.newPage();
    try {
      await page.openApp(`${ctx.server.url}/?mode=pc`, { audioProbe: true });
      await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
      const res = await page.eval(`(() => {
        const sfx = G.sfx, P = G.P, ai = G.cars.find(c => !c.isP);
        if (typeof sfx.updatePassing !== 'function') return { ok: false, reason: 'G.sfx.updatePassing not implemented' };
        const probe = window.__APEX_AUDIO_PROBE__;
        const ev0 = probe.seq;
        const fx = Math.cos(P.a), fy = Math.sin(P.a), rx = -fy, ry = fx;
        P.vx = fx * 90; P.vy = fy * 90; P.spd = 90;
        ai.x = P.x - fx * 30 + rx * 10; ai.y = P.y - fy * 30 + ry * 10;
        ai.vx = fx * 340; ai.vy = fy * 340; ai.spd = 340;
        for (let k = 0; k < 20; k++) {
          ai.x += ai.vx * (1/60); ai.y += ai.vy * (1/60);
          sfx.updatePassing(P, G.cars, G.T, 1/60);
        }
        const evs = probe.since(ev0);
        const hasPan = probe.nodes.stereoPanner > 0 || probe.nodes.panner > 0 || evs.some(e => e.param === 'pan');
        return { ok: true, hasPan, evCount: evs.length, nodes: probe.nodes };
      })()`);
      assert(res.ok, res.reason);
      assert(res.hasPan && res.evCount > 0, `Passing audio missing stereo panning / Doppler events: ${JSON.stringify(res)}`);
    } finally {
      await page.close();
    }
  });

  // =========================================================================
  // F12: F1 MFD-Style HUD (PC & Mobile) (5 tests)
  // =========================================================================
  add('T1-F12-01', 'F12', 'PC HUD displays all required MFD telemetry fields', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const hud = await inspectMfdHud(page);
    assert(hud.ok, hud.reason);
    assert(hud.hasSpeed, 'PC HUD missing visible speed readout');
    assert(hud.hasGear, 'PC HUD missing visible gear readout');
    assert(hud.hasRpm, 'PC HUD missing visible RPM gauge/LEDs');
    assert(hud.hasBatteryPct, 'PC HUD missing battery % readout');
    assert(hud.hasWearPct, 'PC HUD missing tyre wear % readout');
    assert(hud.hasSchematic, 'PC HUD missing car condition schematic');
    assert(hud.hasTyreTemps, `PC HUD missing tyre temperature (°C) readout (found=${hud.tempMatchesCount})`);
    assert(hud.hasMinimap, 'PC HUD missing rendered minimap (#mm)');
  });

  add('T1-F12-02', 'F12', 'PC HUD has zero overlap and stays inside 1280x720 viewport', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const hud = await inspectMfdHud(page);
    assert(hud.ok, hud.reason);
    assertEqual(hud.overflows.length, 0, `PC HUD viewport overflow: ${JSON.stringify(hud.overflows)}`);
    assertEqual(hud.overlaps.length, 0, `PC HUD widget overlaps: ${JSON.stringify(hud.overlaps)}`);
  });

  add('T1-F12-03', 'F12', 'Mobile HUD (mobile.html) displays MFD telemetry including wear, schematic & temps', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'race', skipLights: true });
    const hud = await inspectMfdHud(page);
    assert(hud.ok, hud.reason);
    assert(hud.hasSpeed && hud.hasGear, 'Mobile HUD missing speed or gear');
    assert(hud.hasBatteryPct, 'Mobile HUD missing battery % readout');
    assert(hud.hasWearPct, 'Mobile HUD missing visible tyre wear % readout');
    assert(hud.hasSchematic, 'Mobile HUD missing car condition schematic');
    assert(hud.hasTyreTemps, `Mobile HUD missing tyre temps °C (found=${hud.tempMatchesCount})`);
    assert(hud.hasMinimap, 'Mobile HUD missing minimap');
  });

  add('T1-F12-04', 'F12', 'Mobile HUD (mobile.html) has zero overlap at 844x390', async (ctx) => {
    const page = await ctx.getSharedMobilePage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.marina, sess: 'race', skipLights: true });
    const hud = await inspectMfdHud(page);
    assert(hud.ok, hud.reason);
    assertEqual(hud.overflows.length, 0, `Mobile HUD viewport overflow: ${JSON.stringify(hud.overflows)}`);
    assertEqual(hud.overlaps.length, 0, `Mobile HUD overlaps at 844x390: ${JSON.stringify(hud.overlaps)}`);
  });

  add('T1-F12-05', 'F12', 'Car condition schematic & tyre widget update live on damage & heating', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    await startCleanSession(page, { trackIdx: TRACK_INDEX.sepang, sess: 'race', skipLights: true });
    const before = await inspectMfdHud(page);
    assert(before.ok && before.hasSchematic && before.hasTyreTemps,
      `Baseline MFD schematic/tyre temps missing (schematic=${before.hasSchematic}, temps=${before.hasTyreTemps})`);
    await page.eval(`(() => {
      const P = G.P;
      P.dmg = 0.65; P.wear = 0.55;
      if (P.dmgParts) { P.dmgParts.frontWing = 0.8; P.dmgParts.wheels[1] = 1.0; }
      if (P.tyres) { P.tyres[0].temp = 115; P.tyres[0].wear = 0.55; P.tyres[1].attached = false; }
      G._hudT = 1; G.hud(0.1);
    })()`);
    const after = await inspectMfdHud(page);
    assert(after.schematicHtml !== before.schematicHtml || after.hudTextSample !== before.hudTextSample,
      'MFD schematic/tyre widget DOM did not update after damage & heating');
    assert(/115/.test(after.hudTextSample) || /55%/.test(after.hudTextSample),
      `MFD HUD text did not reflect 115°C or 55% wear: ${after.hudTextSample}`);
  });

  // =========================================================================
  // F13: Local v1.5.0 Hygiene (5 tests)
  // =========================================================================
  add('T1-F13-01', 'F13', 'Version constants & changelog reflect v1.5.0', async (ctx) => {
    const page = await ctx.getSharedPcPage();
    const ver = await page.eval(`({ appVer: APP_VER, histVer: PATCH_HISTORY[0] && PATCH_HISTORY[0].ver })`);
    assertEqual(ver.appVer, '1.5.0', 'APP_VER');
    assertEqual(ver.histVer, '1.5.0', 'PATCH_HISTORY[0].ver');
    const cl = fs.readFileSync(path.join(ctx.rootDir, 'CHANGELOG.md'), 'utf8');
    assert(cl.includes('1.5.0'), 'CHANGELOG.md does not mention 1.5.0');
  });

  add('T1-F13-02', 'F13', 'No v1.5.0 commits created in local git history', async (ctx) => {
    const log = runGit(ctx.rootDir, ['log', '-n', '10', '--format=%H:%s']);
    const headShort = runGit(ctx.rootDir, ['rev-parse', '--short', 'HEAD']);
    assert(!/1\.5\.0/.test(log), `Found v1.5.0 commit in local git log:\n${log}`);
    assertEqual(headShort, '03a4f7c', 'HEAD must remain at pre-patch baseline commit 03a4f7c');
  });

  add('T1-F13-03', 'F13', 'Zero pushes to origin (origin/main unchanged)', async (ctx) => {
    const originHead = runGit(ctx.rootDir, ['rev-parse', '--short', 'origin/main']);
    const originLog = runGit(ctx.rootDir, ['log', 'origin/main', '-n', '5', '--format=%H:%s']);
    assertEqual(originHead, 'a05cb82', 'refs/remotes/origin/main shifted from baseline a05cb82');
    assert(!/1\.5\.0/.test(originLog), `Found v1.5.0 commit on origin/main:\n${originLog}`);
  });

  add('T1-F13-04', 'F13', 'Changes exist locally as uncommitted working tree modifications', async (ctx) => {
    const status = runGit(ctx.rootDir, ['status', '--porcelain']);
    const lines = status.split(/\r?\n/).filter((l) => l.trim() && !l.includes('tests/e2e'));
    assert(lines.length > 0, 'Expected uncommitted local v1.5.0 changes outside tests/e2e/');
  });

  add('T1-F13-05', 'F13', 'No temporary/garbage artifacts or accidental AGENTS.md/GEMINI.md in repo', async (ctx) => {
    const files = walkFiles(ctx.rootDir);
    const bad = files.filter((f) => {
      const base = path.basename(f);
      const inTests = f.includes(`${path.sep}tests${path.sep}`);
      return base === 'AGENTS.md' || base === 'GEMINI.md' || base === 'temp.md' || base === 'output.txt' || (inTests && /\.blend1$/i.test(base));
    });
    assertEqual(bad.length, 0, `Forbidden/garbage artifacts found in repo: ${bad.join(', ')}`);
  });

  return tests;
}

module.exports = { buildTier1Tests };
