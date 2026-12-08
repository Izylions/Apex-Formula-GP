'use strict';

const path = require('path');
const { ensureServer } = require('./lib/server');
const { launchBrowser } = require('./lib/cdp');
const { buildTier1Tests } = require('./tiers/tier1');
const { buildTier2Tests } = require('./tiers/tier2');
const { buildTier3Tests } = require('./tiers/tier3');
const { buildTier4Tests } = require('./tiers/tier4');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const opts = {
    tiers: null,
    features: null,
    json: false,
    verbose: false,
    help: false
  };
  for (const arg of argv) {
    if (arg === '--json') opts.json = true;
    else if (arg === '--verbose' || arg === '-v') opts.verbose = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('--tier=')) {
      const vals = arg.slice(7).split(',').map((s) => Number(s.trim())).filter((n) => [1, 2, 3, 4].includes(n));
      if (vals.length) opts.tiers = new Set([...(opts.tiers || []), ...vals]);
    } else if (arg.startsWith('--feature=')) {
      const vals = arg.slice(10).split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^F([1-9]|1[0-3])$/.test(s));
      if (vals.length) opts.features = new Set([...(opts.features || []), ...vals]);
    }
  }
  return opts;
}

function loadAllTests() {
  return [
    ...buildTier1Tests(),
    ...buildTier2Tests(),
    ...buildTier3Tests(),
    ...buildTier4Tests()
  ];
}

function summarize(results) {
  const byTier = {};
  const byFeature = {};
  for (let t = 1; t <= 4; t++) byTier[t] = { total: 0, passed: 0, failed: 0 };
  for (let f = 1; f <= 13; f++) byFeature[`F${f}`] = { total: 0, passed: 0, failed: 0 };

  let passed = 0;
  let failed = 0;
  for (const r of results) {
    if (r.status === 'PASS') passed++;
    else failed++;
    if (byTier[r.tier]) {
      byTier[r.tier].total++;
      if (r.status === 'PASS') byTier[r.tier].passed++;
      else byTier[r.tier].failed++;
    }
    const fList = r.features && r.features.length ? r.features : [r.feature];
    for (const f of fList) {
      if (byFeature[f]) {
        byFeature[f].total++;
        if (r.status === 'PASS') byFeature[f].passed++;
        else byFeature[f].failed++;
      }
    }
  }
  return { total: results.length, passed, failed, byTier, byFeature };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node tests/e2e/run.js [--tier=1|2|3|4] [--feature=F1..F13] [--json] [--verbose]');
    process.exit(0);
  }

  let tests = loadAllTests();
  if (opts.tiers) tests = tests.filter((t) => opts.tiers.has(t.tier));
  if (opts.features) {
    tests = tests.filter((t) => opts.features.has(t.feature) || (t.features && t.features.some((f) => opts.features.has(f))));
  }

  if (!tests.length) {
    console.error('No tests matched filters.');
    process.exit(1);
  }

  const startAll = Date.now();
  let server = null;
  let browser = null;
  let sharedPc = null;
  let sharedMobile = null;

  const cleanup = async () => {
    if (sharedPc) { try { await sharedPc.close(); } catch {} sharedPc = null; }
    if (sharedMobile) { try { await sharedMobile.close(); } catch {} sharedMobile = null; }
    if (browser) { try { await browser.close(); } catch {} browser = null; }
    if (server) { try { await server.close(); } catch {} server = null; }
  };

  const onSig = async () => {
    await cleanup();
    process.exit(1);
  };
  process.once('SIGINT', onSig);
  process.once('SIGTERM', onSig);

  const results = [];
  try {
    server = await ensureServer({ rootDir: ROOT_DIR, host: '127.0.0.1', port: 8089 });
    browser = await launchBrowser();

    if (!opts.json) {
      console.log(`Apex GP E2E Runner | Server: ${server.url} (owned=${server.owned}) | Browser: ${path.basename(browser.exePath)} (${browser.swiftshader ? 'SwiftShader' : 'Hardware ANGLE'}) | Tests: ${tests.length}`);
    }

    const ctx = {
      rootDir: ROOT_DIR,
      server,
      browser,
      async getSharedPcPage() {
        const alive = sharedPc && sharedPc.conn && sharedPc.conn.ws && sharedPc.conn.ws.readyState === WebSocket.OPEN && sharedPc.pageErrors.length === 0;
        if (!alive) {
          if (sharedPc) { try { await sharedPc.close(); } catch {} }
          sharedPc = await browser.newPage();
          await sharedPc.openApp(`${server.url}/?mode=pc`, { width: 1280, height: 720 });
        } else {
          sharedPc.clearErrors();
        }
        return sharedPc;
      },
      async getSharedMobilePage() {
        const alive = sharedMobile && sharedMobile.conn && sharedMobile.conn.ws && sharedMobile.conn.ws.readyState === WebSocket.OPEN && sharedMobile.pageErrors.length === 0;
        if (!alive) {
          if (sharedMobile) { try { await sharedMobile.close(); } catch {} }
          sharedMobile = await browser.newPage();
          await sharedMobile.openApp(`${server.url}/mobile.html`, {
            width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true
          });
        } else {
          sharedMobile.clearErrors();
        }
        return sharedMobile;
      }
    };

    for (const t of tests) {
      const t0 = Date.now();
      let status = 'PASS';
      let detail = '';
      try {
        await t.fn(ctx);
      } catch (err) {
        status = 'FAIL';
        detail = err && err.message ? err.message : String(err);
      }
      const durationMs = Date.now() - t0;
      results.push({
        id: t.id,
        tier: t.tier,
        feature: t.feature,
        features: t.features || [t.feature],
        name: t.name,
        status,
        durationMs,
        detail
      });

      if (!opts.json) {
        if (status === 'FAIL' || opts.verbose) {
          const tag = status === 'PASS' ? 'PASS' : 'FAIL';
          console.log(`[${tag}] ${t.id} (${t.feature}) ${t.name} [${durationMs}ms]${detail ? ' -> ' + detail : ''}`);
        }
      }
    }
  } finally {
    await cleanup();
  }

  const totalDurationMs = Date.now() - startAll;
  const sum = summarize(results);

  if (opts.json) {
    console.log(JSON.stringify({
      durationMs: totalDurationMs,
      summary: { total: sum.total, passed: sum.passed, failed: sum.failed },
      byTier: sum.byTier,
      byFeature: sum.byFeature,
      results
    }, null, 2));
  } else {
    console.log('\n--- Summary by Tier ---');
    for (let t = 1; t <= 4; t++) {
      const b = sum.byTier[t];
      if (b.total) console.log(`  Tier ${t}: ${b.passed}/${b.total} passed (${b.failed} failed)`);
    }
    console.log('\n--- Summary by Feature ---');
    for (let f = 1; f <= 13; f++) {
      const key = `F${f}`;
      const b = sum.byFeature[key];
      if (b.total) console.log(`  ${key.padEnd(3)}: ${b.passed}/${b.total} passed (${b.failed} failed)`);
    }
    console.log(`\nTOTAL: ${sum.passed}/${sum.total} passed, ${sum.failed} failed in ${(totalDurationMs / 1000).toFixed(2)}s`);
  }

  process.exit(sum.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});
