#!/usr/bin/env node
/**
 * Playwright Headless Chromium Peer-Kernel Benchmark Runner.
 * Serves repo root over HTTP with COOP/COEP headers for SharedArrayBuffer & instantiateStreaming.
 *
 * Usage:
 *   node benchmarks/run-browser.mjs [--runs 50] [--warmup 3] [--max-scene-seconds 30]
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenes', 'manifest.json'), 'utf8'));

function parseArgs(argv) {
  const opts = {
    runs: 50,
    warmup: 3,
    maxSceneSeconds: 30,
    out: path.join(__dirname, 'results', 'latest-browser.json'),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--runs') opts.runs = Math.max(1, Number(argv[++i]));
    else if (a === '--warmup') opts.warmup = Math.max(0, Number(argv[++i]));
    else if (a === '--max-scene-seconds') opts.maxSceneSeconds = Math.max(2, Number(argv[++i]));
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
  }
  return opts;
}

async function importPlaywright() {
  const localPw = path.join(repoRoot, 'web-app', 'node_modules', 'playwright', 'index.mjs');
  if (fs.existsSync(localPw)) {
    return import(localPw);
  }
  return import('playwright');
}

function getMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.wasm') return 'application/wasm';
  if (ext === '.js' || ext === '.mjs') return 'application/javascript; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.html') return 'text/html; charset=utf-8';
  return 'application/octet-stream';
}

function startStaticServer() {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>`;
  const server = http.createServer((req, res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cache-Control', 'no-store');

    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/__bench.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    const abs = path.resolve(repoRoot, '.' + urlPath);
    if (!abs.startsWith(repoRoot) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': getMime(abs) });
    fs.createReadStream(abs).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { chromium } = await importPlaywright();
  const { server, port } = await startStaticServer();

  const scenesXml = {};
  for (const sc of manifest.scenes) {
    scenesXml[sc.id] = fs.readFileSync(path.join(__dirname, 'scenes', sc.cdml), 'utf8');
  }

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(0);
    await page.goto(`http://127.0.0.1:${port}/__bench.html`, { waitUntil: 'load' });

    const coi = await page.evaluate(() => self.crossOriginIsolated);
    if (!coi) throw new Error('Browser context is not crossOriginIsolated (COOP/COEP headers required)');

    console.log(`=== OpenCAD Playwright Chromium Benchmark (runs=${opts.runs}, warmup=${opts.warmup}) ===`);
    const browserData = await page.evaluate(
      async ({ runs, warmup, maxSceneSeconds, scenesXml, manifest }) => {
        const mod = await import('/benchmarks/lib/browser-eval.mjs');
        return mod.runBrowserBench({ runs, warmup, maxSceneSeconds, scenesXml, manifest });
      },
      { runs: opts.runs, warmup: opts.warmup, maxSceneSeconds: opts.maxSceneSeconds, scenesXml, manifest }
    );

    const browserVersion = browser.version();
    let gitSha = 'unknown';
    try { gitSha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch {}

    const payload = {
      environment: 'chromium',
      browserVersion,
      timestamp: new Date().toISOString(),
      gitSha,
      config: { targetRuns: opts.runs, warmupRuns: opts.warmup, maxSceneSeconds: opts.maxSceneSeconds },
      ...browserData,
    };

    for (const [kId, kData] of Object.entries(payload.kernels)) {
      const cs = kData.coldStart?.initMs;
      console.log(`  [${kId}] stream cold-start: med=${cs?.median?.toFixed(2)} ms p95=${cs?.p95?.toFixed(2)} ms (n=${cs?.n})`);
      for (const [sId, sr] of Object.entries(kData.scenes || {})) {
        if (!sr.unsupported) {
          console.log(`    ${sId}: med=${sr.latencyMs?.median?.toFixed(2)} ms p95=${sr.latencyMs?.p95?.toFixed(2)} ms (n=${sr.latencyMs?.n}) mem=${sr.peakMemoryMB} MB`);
        }
      }
    }

    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.writeFileSync(opts.out, JSON.stringify(payload, null, 2));
    console.log(`Wrote Chromium benchmark results to ${opts.out}`);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
