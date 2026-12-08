'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { sleep } = require('./cdp');

const PERMANENT_TRACKS = ['sepang', 'monza', 'spa', 'silver', 'imola', 'bahrain'];
const STREET_TRACKS = ['marina', 'monaco', 'jeddah'];
const TRACK_INDEX = {
  sepang: 0,
  marina: 1,
  bahrain: 2,
  spa: 3,
  silver: 4,
  monaco: 5,
  imola: 6,
  monza: 7,
  jeddah: 8
};

function glbPath(rootDir, rel) {
  return path.join(rootDir, 'assets', 'models', rel);
}

function trackGlbPath(rootDir, id) {
  return path.join(rootDir, 'assets', 'models', 'tracks', `${id}.glb`);
}

function runGit(rootDir, args) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

function walkFiles(dir, skipDirs = new Set(['.git', 'node_modules'])) {
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    const entries = fs.readdirSync(cur, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name)) stack.push(path.join(cur, e.name));
      } else {
        out.push(path.join(cur, e.name));
      }
    }
  }
  return out;
}

/**
 * Ensures a clean race/practice session on an already-open app page.
 * Uses real `G.startSeries()` after setting `G.sel` & `G.flow` cleanly,
 * then advances past the 260ms fade until `G.state === 'race'` (or `'lights'`).
 */
async function startCleanSession(page, {
  trackIdx = 0,
  teamIdx = 0,
  drvIdx = 0,
  tire = 'M',
  laps = 3,
  sess = 'race',
  diff = 'normal',
  ea = 'on',
  sa = 'off',
  ba = 'off',
  ln = 'corner',
  skipLights = true
} = {}) {
  await page.eval(`(() => {
    if (!window.G) throw new Error('window.G missing');
    if (G.state !== 'menu') G.quitNow();
    G.closePeerModals && G.closePeerModals(null);
    Object.assign(G.set, {
      gfx: 'balanced', detail: 'high', shadows: true, rt: true, res: 1, fov: 75, steer: 1, mu: false
    });
    if (G.sfx) { G.sfx.mu = false; G.sfx.ev = 0.7; G.sfx.sv = 0.7; G.sfx.mus = true; }
    Object.assign(G.sel, {
      track: ${trackIdx}, team: ${teamIdx}, drv: ${drvIdx}, tire: ${JSON.stringify(tire)},
      laps: ${laps}, sess: ${JSON.stringify(sess)}, diff: ${JSON.stringify(diff)},
      ea: ${JSON.stringify(ea)}, sa: ${JSON.stringify(sa)}, ba: ${JSON.stringify(ba)},
      ln: ${JSON.stringify(ln)}, yr: 2027
    });
    G.flow = { mode: 'gp', queue: [${trackIdx}] };
    G.startSeries();
  })()`);

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const st = await page.eval(`(() => ({
      state: G.state,
      hasP: !!G.P,
      curTrack: G.curTrack,
      fading: !!G.fading
    }))()`);
    if (st.hasP && (st.state === 'race' || st.state === 'lights')) {
      if (st.state === 'lights' && skipLights) {
        await page.eval(`(() => {
          G.lt = 4.6 + (G.hold || 2.5);
          G.update(1 / 60);
          G.frame(1 / 60, 1);
          G.hud(1 / 60);
        })()`);
      }
      await page.eval(`(() => { G._hudT = 1; G.hud(1 / 60); })()`);
      return;
    }
    await sleep(50);
  }
  throw new Error('Timed out starting clean session');
}

/**
 * Inspects MFD HUD semantics and layout in browser without brittle private class coupling.
 */
async function inspectMfdHud(page) {
  return page.eval(`(() => {
    const hud = document.getElementById('hud');
    if (!hud) return { ok: false, reason: '#hud missing' };
    const hudStyle = getComputedStyle(hud);
    if (hudStyle.display === 'none') return { ok: false, reason: '#hud is hidden' };

    const isVis = (el) => {
      if (!el) return false;
      let cur = el;
      while (cur && cur !== document.body) {
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
        cur = cur.parentElement;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };

    const spdEl = document.getElementById('spd');
    const gearEl = document.getElementById('gear');
    const revEl = document.getElementById('rev');
    const rpmArcEl = document.getElementById('rpmArc');
    const ersEl = document.getElementById('ers');
    const mmEl = document.getElementById('mm');
    const tinfoEl = document.getElementById('tinfo');
    const hudText = hud.innerText || '';

    const hasSpeed = !!(spdEl && isVis(spdEl));
    const hasGear = !!(gearEl && isVis(gearEl));
    const hasRpm = !!((revEl && isVis(revEl) && revEl.children.length >= 8) || (rpmArcEl && isVis(rpmArcEl)));

    // Battery %: check visible % readout near battery/ERS or MFD text containing battery/ERS %
    const ersVis = !!(ersEl && isVis(ersEl));
    const batteryPctEl = hud.querySelector('[id*="bat" i], [id*="ersPct" i], [class*="bat" i], [data-mfd="battery"]');
    const hasBatteryPct = Boolean(
      (batteryPctEl && isVis(batteryPctEl) && /%/.test(batteryPctEl.textContent || '')) ||
      (ersVis && /(?:ERS|BAT|BATTERY)[^\\n]{0,20}\\d+\\s*%/i.test(hudText)) ||
      (ersVis && /\\b100%|\\b\\d{1,3}%/.test((ersEl.parentElement && ersEl.parentElement.parentElement && ersEl.parentElement.parentElement.innerText) || ''))
    );

    // Wear %: visible wear readout (must be visible on the active platform, not hidden on mobile)
    const wearEl = hud.querySelector('[id*="wear" i], [class*="wear" i], [data-mfd="wear"]');
    const hasWearPct = Boolean(
      (wearEl && isVis(wearEl) && /\\d+/.test(wearEl.textContent || '')) ||
      (tinfoEl && isVis(tinfoEl) && /wear\\s*\\d+%/i.test(tinfoEl.textContent || '')) ||
      /wear[^\\n]{0,20}\\d+\\s*%/i.test(hudText)
    );

    // Car condition schematic: dedicated SVG/Canvas/DOM schematic with per-part elements (wings, body/sidepods, 4 wheels)
    const schemCand = [...hud.querySelectorAll('svg, canvas, [id*="schem" i], [id*="carCond" i], [id*="dmg" i], [class*="schem" i], [class*="car-cond" i], [data-mfd="schematic"]')].filter(el => {
      if (!isVis(el)) return false;
      if (el.id === 'mm' || el.classList.contains('sim-gauge')) return false;
      const partCount = el.querySelectorAll('[data-part], [data-dmg], [id*="fw" i], [id*="rw" i], [id*="wh" i], [id*="sp" i], path, rect, circle, ellipse, polygon').length;
      return el.tagName === 'CANVAS' || partCount >= 4 || /schem|cond|dmg/i.test((el.id || '') + ' ' + (el.className || ''));
    });
    const hasSchematic = schemCand.length > 0;
    const schematicHtml = schemCand[0] ? schemCand[0].outerHTML.slice(0, 800) : '';

    // Tyre temperatures (°C) & condition
    const tempNodes = [...hud.querySelectorAll('[id*="temp" i], [class*="temp" i], [data-mfd*="temp" i], [data-tyre]')].filter(isVis);
    const tempMatches = hudText.match(/\\d{2,3}\\s*°\\s*C?/g) || [];
    const hasTyreTemps = tempNodes.length >= 2 || tempMatches.length >= 4;

    // Minimap
    let hasMinimap = false;
    if (mmEl && isVis(mmEl)) {
      const ctx = mmEl.getContext('2d');
      if (ctx) {
        const px = ctx.getImageData(0, 0, Math.min(mmEl.width, 120), Math.min(mmEl.height, 120)).data;
        for (let i = 3; i < px.length; i += 4) {
          if (px[i] > 0) { hasMinimap = true; break; }
        }
      }
    }

    // Collect top-level visible HUD widget boxes for overlap & viewport containment check
    const vw = window.innerWidth, vh = window.innerHeight;
    const skipIds = new Set(['msg', 'fx']);
    const boxes = [];
    const overflows = [];
    const overlaps = [];
    const collectBox = (el, selLabel) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0.5 || r.height <= 0.5) return;
      const box = {
        sel: selLabel,
        left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height
      };
      boxes.push(box);
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
        overflows.push(box);
      }
    };
    for (const ch of hud.children) {
      if (skipIds.has(ch.id)) continue;
      if (!isVis(ch)) continue;
      // Ignore transient modal-like popups unless explicitly active
      if ((ch.id === 'pitLim' || ch.id === 'pitPop') && !ch.classList.contains('on')) continue;
      if (ch.id === 'svc' && getComputedStyle(ch).display === 'none') continue;
      // #tc is an inset:0 pointer-events:none overlay container; measure its actual touch buttons
      if (ch.id === 'tc') {
        for (const btn of ch.children) {
          if (!isVis(btn)) continue;
          collectBox(btn, btn.id ? '#' + btn.id : '#tc>.tb');
        }
        continue;
      }
      const sel = ch.id ? '#' + ch.id : (ch.className ? '.' + String(ch.className).trim().split(/\\s+/)[0] : ch.tagName);
      collectBox(ch, sel);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix * iy > 2) {
          overlaps.push({ a: a.sel, b: b.sel, area: Math.round(ix * iy), ix: Math.round(ix), iy: Math.round(iy) });
        }
      }
    }

    return {
      ok: true,
      vw, vh,
      hasSpeed,
      hasGear,
      hasRpm,
      hasBatteryPct,
      hasWearPct,
      hasSchematic,
      schematicHtml,
      hasTyreTemps,
      tempMatchesCount: tempMatches.length,
      hasMinimap,
      boxes,
      overflows,
      overlaps,
      hudTextSample: hudText.slice(0, 400)
    };
  })()`);
}

module.exports = {
  PERMANENT_TRACKS,
  STREET_TRACKS,
  TRACK_INDEX,
  glbPath,
  trackGlbPath,
  runGit,
  walkFiles,
  startCleanSession,
  inspectMfdHud
};
