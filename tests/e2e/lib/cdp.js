'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const BROWSER_CANDIDATES = [
  process.env.APEX_BROWSER,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : null,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  throw new Error(`No Chromium/Edge binary found. Checked: ${BROWSER_CANDIDATES.join(', ')}`);
}

function makeTempDir() {
  const base = process.env.APEX_E2E_TMP || os.tmpdir();
  fs.mkdirSync(base, { recursive: true });
  const dir = path.join(base, `apex_cdp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CdpConnection {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const onErr = (err) => {
        cleanup();
        reject(new Error(`CDP WebSocket error (${this.wsUrl}): ${err.message || err}`));
      };
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const cleanup = () => {
        ws.removeEventListener('error', onErr);
        ws.removeEventListener('open', onOpen);
      };
      ws.addEventListener('error', onErr);
      ws.addEventListener('open', onOpen);

      ws.addEventListener('message', (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.id != null) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.error) {
              entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message || JSON.stringify(msg.error)}`));
            } else {
              entry.resolve(msg.result || {});
            }
          }
        } else if (msg.method) {
          const cbs = this.listeners.get(msg.method);
          if (cbs) {
            for (const cb of cbs) {
              try { cb(msg.params || {}); } catch {}
            }
          }
        }
      });

      ws.addEventListener('close', () => {
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error(`CDP connection closed during ${entry.method}`));
        }
        this.pending.clear();
      });
    });
  }

  on(method, cb) {
    let set = this.listeners.get(method);
    if (!set) {
      set = new Set();
      this.listeners.set(method, set);
    }
    set.add(cb);
    return () => set.delete(cb);
  }

  send(method, params = {}, timeoutMs = 20000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP socket not open for ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms): ${method}`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
        this.ws.close();
      }
    } catch {}
  }
}

const KEY_INFO = {
  KeyW: { key: 'w', code: 'KeyW', vk: 87 },
  KeyA: { key: 'a', code: 'KeyA', vk: 65 },
  KeyS: { key: 's', code: 'KeyS', vk: 83 },
  KeyD: { key: 'd', code: 'KeyD', vk: 68 },
  KeyC: { key: 'c', code: 'KeyC', vk: 67 },
  KeyL: { key: 'l', code: 'KeyL', vk: 76 },
  KeyM: { key: 'm', code: 'KeyM', vk: 77 },
  KeyP: { key: 'p', code: 'KeyP', vk: 80 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  Space: { key: ' ', code: 'Space', vk: 32 },
  Enter: { key: 'Enter', code: 'Enter', vk: 13 },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Digit1: { key: '1', code: 'Digit1', vk: 49 },
  Digit2: { key: '2', code: 'Digit2', vk: 50 },
  Digit3: { key: '3', code: 'Digit3', vk: 51 },
  F3: { key: 'F3', code: 'F3', vk: 114 }
};

const AUDIO_PROBE_SCRIPT = `
(function(){
  if (window.__APEX_AUDIO_PROBE__) return;
  const probe = window.__APEX_AUDIO_PROBE__ = {
    contexts: [],
    nodes: { oscillator: 0, bufferSource: 0, filter: 0, panner: 0, stereoPanner: 0, gain: 0, waveshaper: 0 },
    oscillators: [],
    filters: [],
    panners: [],
    gains: [],
    events: [],
    seq: 0,
    since(s) { return probe.events.filter(e => e.seq >= s); },
    pushEv(ev) {
      ev.seq = probe.seq++;
      if (probe.events.length >= 3000) probe.events.shift();
      probe.events.push(ev);
    },
    htmlAudio: { created: 0, played: 0, paused: 0, errors: 0, srcs: [] }
  };
  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    const compSet = new WeakSet();
    const wrapParam = (param, ownerTag, paramName) => {
      if (!param || param.__probed) return param;
      param.__probed = true;
      for (const m of ['setValueAtTime', 'setTargetAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) {
        const orig = param[m];
        if (typeof orig === 'function') {
          param[m] = function(val, t) {
            probe.pushEv({ kind: m, owner: ownerTag, param: paramName, value: Number(val), time: Number(t) });
            return orig.apply(this, arguments);
          };
        }
      }
      return param;
    };
    const WrappedAC = function(...args) {
      const ctx = new OrigAC(...args);
      probe.contexts.push(ctx);
      const wrapCreate = (method, fn) => {
        const orig = ctx[method];
        if (typeof orig !== 'function') return;
        ctx[method] = function(...a) {
          const node = orig.apply(this, a);
          try { fn(node); } catch {}
          return node;
        };
      };
      wrapCreate('createOscillator', (n) => {
        probe.nodes.oscillator++;
        const rec = { id: probe.nodes.oscillator, type: n.type, freq: n.frequency.value, started: 0, stopped: 0 };
        probe.oscillators.push(rec);
        wrapParam(n.frequency, 'osc#' + rec.id, 'frequency');
        const origStart = n.start.bind(n);
        n.start = function(when) {
          rec.started++;
          rec.type = n.type;
          rec.freq = n.frequency.value;
          probe.pushEv({ kind: 'oscStart', owner: 'osc#' + rec.id, type: n.type, freq: n.frequency.value, time: when || 0 });
          return origStart(...arguments);
        };
        const origStop = n.stop.bind(n);
        n.stop = function(when) {
          rec.stopped++;
          probe.pushEv({ kind: 'oscStop', owner: 'osc#' + rec.id, time: when || 0 });
          return origStop(...arguments);
        };
      });
      wrapCreate('createBufferSource', (n) => {
        probe.nodes.bufferSource++;
        const id = probe.nodes.bufferSource;
        const origStart = n.start.bind(n);
        n.start = function(when) {
          probe.pushEv({ kind: 'bufStart', owner: 'buf#' + id, loop: !!n.loop, time: when || 0 });
          return origStart(...arguments);
        };
      });
      wrapCreate('createBiquadFilter', (n) => {
        probe.nodes.filter++;
        const rec = { id: probe.nodes.filter, type: n.type, freq: n.frequency.value };
        probe.filters.push(rec);
        wrapParam(n.frequency, 'flt#' + rec.id, 'frequency');
      });
      wrapCreate('createStereoPanner', (n) => {
        probe.nodes.stereoPanner++;
        const rec = { id: probe.nodes.stereoPanner, kind: 'stereo', pan: n.pan.value };
        probe.panners.push(rec);
        wrapParam(n.pan, 'pan#' + rec.id, 'pan');
      });
      wrapCreate('createPanner', (n) => {
        probe.nodes.panner++;
        const rec = { id: probe.nodes.panner, kind: '3d' };
        probe.panners.push(rec);
        wrapParam(n.positionX, 'p3d#' + rec.id, 'positionX');
        wrapParam(n.positionZ, 'p3d#' + rec.id, 'positionZ');
      });
      wrapCreate('createDynamicsCompressor', (n) => {
        compSet.add(n);
      });
      wrapCreate('createGain', (n) => {
        probe.nodes.gain++;
        const rec = { id: probe.nodes.gain, node: n, toDest: false, toMaster: false };
        probe.gains.push(rec);
        const origConn = n.connect.bind(n);
        n.connect = function(dest) {
          if (dest === ctx.destination) { rec.toDest = true; rec.toMaster = true; }
          else if (dest && compSet.has(dest)) { rec.toMaster = true; }
          return origConn(...arguments);
        };
        wrapParam(n.gain, 'gain#' + rec.id, 'gain');
      });
      wrapCreate('createWaveShaper', () => {
        probe.nodes.waveshaper++;
      });
      return ctx;
    };
    WrappedAC.prototype = OrigAC.prototype;
    window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }
  const OrigAudio = window.Audio;
  if (OrigAudio) {
    window.Audio = function(src) {
      probe.htmlAudio.created++;
      if (src) probe.htmlAudio.srcs.push(String(src));
      const a = new OrigAudio(src);
      const op = a.play.bind(a);
      a.play = function() {
        probe.htmlAudio.played++;
        return op(...arguments);
      };
      const opause = a.pause.bind(a);
      a.pause = function() {
        probe.htmlAudio.paused++;
        return opause(...arguments);
      };
      a.addEventListener('error', () => { probe.htmlAudio.errors++; });
      return a;
    };
    window.Audio.prototype = OrigAudio.prototype;
  }
})();
`;

class PageSession {
  constructor(browser, targetId, conn) {
    this.browser = browser;
    this.targetId = targetId;
    this.conn = conn;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];
    this.requestUrls = new Map();
    this._audioInjected = false;
    this._setupListeners();
  }

  _setupListeners() {
    this.conn.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const txt = (p.args || []).map((a) => a.value != null ? a.value : a.description || '').join(' ');
        this.consoleErrors.push(txt);
      }
    });
    this.conn.on('Runtime.exceptionThrown', (p) => {
      const det = p.exceptionDetails || {};
      const msg = (det.exception && det.exception.description) || det.text || 'Uncaught exception';
      this.pageErrors.push(msg);
    });
    this.conn.on('Log.entryAdded', (p) => {
      const e = p.entry || {};
      if (e.level === 'error' && e.source !== 'network') {
        this.consoleErrors.push(`${e.source}: ${e.text}`);
      }
    });
    this.conn.on('Network.requestWillBeSent', (p) => {
      if (p.requestId && p.request) {
        this.requestUrls.set(p.requestId, p.request.url);
      }
    });
    this.conn.on('Network.loadingFailed', (p) => {
      const url = this.requestUrls.get(p.requestId) || '';
      if (p.canceled) return;
      this.failedRequests.push({ url, errorText: p.errorText || 'loadingFailed', type: p.type || '' });
    });
  }

  clearErrors() {
    this.consoleErrors.length = 0;
    this.pageErrors.length = 0;
    this.failedRequests.length = 0;
  }

  async enableDomains() {
    await this.conn.send('Page.enable');
    await this.conn.send('Runtime.enable');
    await this.conn.send('Network.enable');
    await this.conn.send('Log.enable');
  }

  async injectAudioProbe() {
    if (this._audioInjected) return;
    await this.conn.send('Page.enable');
    await this.conn.send('Page.addScriptToEvaluateOnNewDocument', { source: AUDIO_PROBE_SCRIPT });
    this._audioInjected = true;
  }

  async eval(expression, { awaitPromise = true, timeoutMs = 20000 } = {}) {
    const res = await this.conn.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    }, timeoutMs);
    if (res.exceptionDetails) {
      const det = res.exceptionDetails;
      const msg = (det.exception && (det.exception.description || det.exception.value)) || det.text || 'Eval exception';
      throw new Error(msg);
    }
    return res.result ? res.result.value : undefined;
  }

  async setViewport({ width = 1280, height = 720, deviceScaleFactor = 1, isMobile = false, hasTouch = false } = {}) {
    await this.conn.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: !!isMobile
    });
    await this.conn.send('Emulation.setTouchEmulationEnabled', {
      enabled: !!hasTouch,
      maxTouchPoints: hasTouch ? 5 : 1
    });
  }

  async openApp(url, opts = {}) {
    const {
      width = 1280,
      height = 720,
      deviceScaleFactor = 1,
      isMobile = false,
      hasTouch = false,
      audioProbe = false,
      timeoutMs = 25000
    } = opts;

    this.clearErrors();
    await this.enableDomains();
    if (audioProbe) await this.injectAudioProbe();
    await this.setViewport({ width, height, deviceScaleFactor, isMobile, hasTouch });
    await this.conn.send('Page.navigate', { url });

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const cdnFail = this.failedRequests.find((r) => /cdnjs\.|jsdelivr\.|unpkg\.com/.test(r.url));
      if (cdnFail) {
        throw new Error(`[ENV/CDN] External dependency failed (${cdnFail.url}: ${cdnFail.errorText}). Run outside isolated sandbox.`);
      }
      const ready = await this.eval(`(() => ({
        doc: document.readyState,
        hasThree: typeof THREE !== 'undefined',
        hasG: !!window.G,
        fired: !!(window.ASSETS && window.ASSETS._fired),
        state: window.G ? window.G.state : null,
        scr: window.G ? window.G.scr : null
      }))()`, { awaitPromise: false }).catch(() => null);
      if (ready && ready.doc === 'complete' && ready.hasG && ready.fired) {
        await sleep(80);
        return ready;
      }
      await sleep(100);
    }
    throw new Error(`Timed out waiting for Apex GP app ready at ${url} (failedReqs=${JSON.stringify(this.failedRequests)})`);
  }

  async dismissNews() {
    await sleep(420);
    const vis = await this.eval(`(() => {
      const m = document.getElementById('newsModal');
      return !!(m && getComputedStyle(m).display !== 'none');
    })()`);
    if (vis) {
      await this.clickSelector('#nx');
      await sleep(80);
    }
  }

  async clickSelector(selector) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!ok) throw new Error(`clickSelector: element not found: ${selector}`);
  }

  async pointerTap(selector) {
    const rect = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!rect || rect.w === 0 || rect.h === 0) {
      throw new Error(`pointerTap: element missing or zero-size: ${selector}`);
    }
    await this.conn.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(40);
    await this.conn.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  }

  async pointerHold(selector, ms = 500) {
    const rect = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!rect || rect.w === 0 || rect.h === 0) {
      throw new Error(`pointerHold: element missing or zero-size: ${selector}`);
    }
    await this.conn.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(ms);
    await this.conn.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  }

  async dispatchKey(keyName, down = true) {
    const info = KEY_INFO[keyName] || { key: keyName, code: keyName, vk: 0 };
    await this.conn.send('Input.dispatchKeyEvent', {
      type: down ? 'keyDown' : 'keyUp',
      key: info.key,
      code: info.code,
      windowsVirtualKeyCode: info.vk,
      nativeVirtualKeyCode: info.vk
    });
  }

  async launchQuickRace({
    trackIdx = 0,
    teamIdx = 0,
    drvIdx = 0,
    tire = 'M',
    laps = 3,
    sess = 'practice',
    diff = 'normal',
    ea = 'on',
    sa = 'low',
    ba = 'low',
    ln = 'corner',
    waitGreen = true
  } = {}) {
    await this.dismissNews();
    await this.clickSelector('#bSP');
    await sleep(100);

    // Select circuit card
    await this.eval(`(() => {
      const cards = document.querySelectorAll('#cgrid .tcard');
      const card = cards[${trackIdx}];
      if (!card) throw new Error('Track card ${trackIdx} missing');
      card.click();
    })()`);
    await sleep(80);
    await this.clickSelector('#cNext');
    await sleep(100);

    // Select team & driver
    if (teamIdx !== 0) {
      await this.eval(`(() => {
        while (G.sel.team !== ${teamIdx}) document.getElementById('tNext').click();
      })()`);
    }
    if (drvIdx !== 0) {
      await this.eval(`(() => {
        const cards = document.querySelectorAll('#dcards .dcard');
        if (cards[${drvIdx}]) cards[${drvIdx}].click();
      })()`);
    }
    await this.clickSelector('#dOk');
    await sleep(80);

    // Race settings chips
    await this.eval(`(() => {
      const clickChip = (id, v) => {
        const el = document.querySelector('#' + id + ' button[data-v="' + v + '"]');
        if (el) el.click();
      };
      clickChip('sessc', ${JSON.stringify(sess)});
      clickChip('lapc', ${JSON.stringify(String(laps))});
      clickChip('tires', ${JSON.stringify(tire)});
      clickChip('diffr', ${JSON.stringify(diff)});
      clickChip('ear', ${JSON.stringify(ea)});
      clickChip('sar', ${JSON.stringify(sa)});
      clickChip('bar2', ${JSON.stringify(ba)});
      clickChip('lnr', ${JSON.stringify(ln)});
    })()`);
    await this.clickSelector('#rsNext');
    await sleep(80);
    await this.clickSelector('#rGo');

    // Wait for fade (260ms) + race/lights entry
    const targetState = (sess === 'race' && waitGreen) ? 'race' : null;
    const timeoutMs = this.browser.swiftshader ? 45000 : 20000;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const st = await this.eval(`(() => window.G ? { state: G.state, hasP: !!G.P, cars: G.cars.length } : null)()`);
      if (st && st.hasP) {
        if (targetState) {
          if (st.state === 'race') return st;
        } else if (st.state === 'race' || st.state === 'lights') {
          return st;
        }
      }
      await sleep(120);
    }
    throw new Error(`Timed out waiting for race state (target=${targetState || 'race|lights'})`);
  }

  async stepSim(seconds, dt = 1 / 60) {
    const steps = Math.max(1, Math.round(seconds / dt));
    return this.eval(`(() => {
      const dt = ${dt};
      for (let i = 0; i < ${steps}; i++) {
        G.update(dt);
        G.frame(dt, 1);
        G.hud(dt);
      }
      return {
        state: G.state,
        raceT: G.raceT,
        spd: G.P ? G.P.spd : 0,
        gear: G.P ? G.P.gear : 0,
        dmg: G.P ? G.P.dmg : 0
      };
    })()`);
  }

  async checkHudLayout(selectors) {
    return this.eval(`(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const sels = ${JSON.stringify(selectors)};
      const boxes = [];
      const overflows = [];
      const overlaps = [];
      for (const sel of sels) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0.5 || r.height <= 0.5) continue;
        const box = { sel, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        boxes.push(box);
        if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
          overflows.push({ ...box, vw, vh });
        }
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          const area = ix * iy;
          if (area > 2) {
            overlaps.push({ a: a.sel, b: b.sel, area: Math.round(area), ix: Math.round(ix), iy: Math.round(iy) });
          }
        }
      }
      return { vw, vh, boxes, overflows, overlaps };
    })()`);
  }

  async close() {
    this.conn.close();
    try {
      await this.browser.browserConn.send('Target.closeTarget', { targetId: this.targetId }, 5000);
    } catch {}
  }
}

async function spawnBrowserProcess(exePath, userDataDir, swiftshader) {
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,720'
  ];
  if (swiftshader) {
    args.push(
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist'
    );
  }

  const proc = spawn(exePath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Browser DevTools URL timeout. stderr=${stderr}`));
    }, 15000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (code ${code}). stderr=${stderr}`));
    });
  });

  const u = new URL(wsUrl);
  return { proc, wsUrl, port: Number(u.port) };
}

async function launchBrowser() {
  const exePath = findBrowser();
  let userDataDir = makeTempDir();
  let swiftshader = false;
  let launched = await spawnBrowserProcess(exePath, userDataDir, false);
  let browserConn = new CdpConnection(launched.wsUrl);
  await browserConn.connect();

  const cleanupDir = async (dir) => {
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        if (!fs.existsSync(dir)) return;
      } catch {}
      await sleep(100);
    }
  };

  // Probe WebGL2 on hardware ANGLE first; fall back to SwiftShader only if WebGL2 fails
  let webglOk = false;
  try {
    const { targetId } = await browserConn.send('Target.createTarget', { url: 'about:blank' });
    const pageConn = new CdpConnection(`ws://127.0.0.1:${launched.port}/devtools/page/${targetId}`);
    await pageConn.connect();
    const res = await pageConn.send('Runtime.evaluate', {
      expression: `(() => {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        return !!gl;
      })()`,
      returnByValue: true
    });
    webglOk = !!(res && res.result && res.result.value);
    pageConn.close();
    await browserConn.send('Target.closeTarget', { targetId });
  } catch {
    webglOk = false;
  }

  if (!webglOk) {
    browserConn.close();
    try { launched.proc.kill('SIGKILL'); } catch {}
    await sleep(200);
    await cleanupDir(userDataDir);

    swiftshader = true;
    userDataDir = makeTempDir();
    launched = await spawnBrowserProcess(exePath, userDataDir, true);
    browserConn = new CdpConnection(launched.wsUrl);
    await browserConn.connect();
  }

  const browserObj = {
    exePath,
    port: launched.port,
    proc: launched.proc,
    browserConn,
    swiftshader,
    userDataDir,
    async newPage() {
      const { targetId } = await browserConn.send('Target.createTarget', { url: 'about:blank' });
      const pageConn = new CdpConnection(`ws://127.0.0.1:${launched.port}/devtools/page/${targetId}`);
      await pageConn.connect();
      return new PageSession(browserObj, targetId, pageConn);
    },
    async close() {
      try { browserConn.close(); } catch {}
      try {
        if (!launched.proc.killed) launched.proc.kill();
      } catch {}
      await sleep(150);
      await cleanupDir(userDataDir);
    }
  };

  return browserObj;
}

module.exports = {
  findBrowser,
  launchBrowser,
  PageSession,
  AUDIO_PROBE_SCRIPT,
  sleep
};
