#!/usr/bin/env node
/**
 * Node.js Peer-Kernel Benchmark Runner for OpenCAD vs OpenCASCADE.js, Manifold, and OpenSCAD WASM.
 *
 * Usage:
 *   node benchmarks/run-node.mjs [--runs 50] [--warmup 3] [--max-scene-seconds 45]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { summarize, relativeErrorPct } from './lib/stats.mjs';
import { opencadAdapter } from './adapters/opencad.mjs';
import { manifoldAdapter } from './adapters/manifold.mjs';
import { opencascadeAdapter } from './adapters/opencascade.mjs';
import { openscadAdapter } from './adapters/openscad.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenes', 'manifest.json'), 'utf8'));

function parseArgs(argv) {
  const opts = {
    runs: 50,
    warmup: 3,
    maxSceneSeconds: 45,
    kernels: ['opencad', 'manifold', 'opencascade', 'openscad'],
    scenes: manifest.scenes.map((s) => s.id),
    out: path.join(__dirname, 'results', 'latest-node.json'),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--runs') opts.runs = Math.max(1, Number(argv[++i]));
    else if (a === '--warmup') opts.warmup = Math.max(0, Number(argv[++i]));
    else if (a === '--max-scene-seconds') opts.maxSceneSeconds = Math.max(2, Number(argv[++i]));
    else if (a === '--kernels') opts.kernels = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--scenes') opts.scenes = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
  }
  return opts;
}

const ADAPTERS = {
  opencad: opencadAdapter,
  manifold: manifoldAdapter,
  opencascade: opencascadeAdapter,
  openscad: openscadAdapter,
};

async function runColdStarts(adapter, targetRuns, maxSeconds) {
  const times = [];
  const mems = [];
  const tStart = performance.now();
  for (let i = 0; i < targetRuns; i++) {
    const r = await adapter.coldStartInit();
    times.push(r.elapsedMs);
    if (typeof r.memoryMB === 'number' && Number.isFinite(r.memoryMB)) mems.push(r.memoryMB);
    if (i >= 4 && (performance.now() - tStart) / 1000.0 >= maxSeconds) break;
  }
  return {
    initMs: summarize(times),
    initMemoryMB: mems.length ? Math.max(...mems) : null,
  };
}

async function runSceneBench(adapter, scene, targetRuns, warmup, maxSeconds) {
  // Fresh instance per scene so Peak WASM Linear Memory reflects THIS scene cleanly.
  const ctx = await adapter.createInstance();
  try {
    const probe = await adapter.evaluateScene(ctx, scene.id);
    if (probe.unsupported) {
      return { unsupported: true, reason: probe.reason };
    }

    const warmupCount = probe.elapsedMs > 2000 ? Math.min(1, warmup) : warmup;
    for (let w = 0; w < warmupCount - 1; w++) {
      await adapter.evaluateScene(ctx, scene.id);
    }

    const latencies = [];
    let peakMemMB = probe.peakMemoryMB ?? 0;
    let lastMetric = probe;
    const tStart = performance.now();

    for (let i = 0; i < targetRuns; i++) {
      const res = await adapter.evaluateScene(ctx, scene.id);
      latencies.push(res.elapsedMs);
      if (typeof res.peakMemoryMB === 'number' && res.peakMemoryMB > peakMemMB) {
        peakMemMB = res.peakMemoryMB;
      }
      lastMetric = res;
      if ((i >= 4 || res.elapsedMs >= 5000) && (performance.now() - tStart) / 1000.0 >= maxSeconds) break;
    }

    return {
      unsupported: false,
      latencyMs: summarize(latencies),
      peakMemoryMB: peakMemMB > 0 ? +peakMemMB.toFixed(2) : null,
      vertexCount: lastMetric.vertexCount,
      triangleCount: lastMetric.triangleCount,
      measuredVolumeMm3: +lastMetric.volume.toFixed(4),
      measuredAreaMm2: +lastMetric.surfaceArea.toFixed(4),
      volumeErrorPct: relativeErrorPct(lastMetric.volume, scene.analytical.volume_mm3),
      areaErrorPct: relativeErrorPct(lastMetric.surfaceArea, scene.analytical.surface_area_mm2),
    };
  } finally {
    adapter.disposeInstance(ctx);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let gitSha = 'unknown';
  try {
    gitSha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {}

  const cpuModel = os.cpus()[0]?.model ?? 'unknown';
  const results = {
    environment: 'node',
    timestamp: new Date().toISOString(),
    gitSha,
    host: {
      platform: `${os.platform()} ${os.release()} (${os.arch()})`,
      cpu: cpuModel,
      cores: os.cpus().length,
      ramGB: +(os.totalmem() / 1073741824).toFixed(1),
      nodeVersion: process.version,
    },
    config: {
      targetRuns: opts.runs,
      warmupRuns: opts.warmup,
      maxSceneSeconds: opts.maxSceneSeconds,
    },
    scenes: manifest.scenes.filter((s) => opts.scenes.includes(s.id)),
    kernels: {},
  };

  console.log(`=== OpenCAD Node.js Peer Benchmark Suite (runs=${opts.runs}, warmup=${opts.warmup}) ===`);

  for (const kId of opts.kernels) {
    const adapter = ADAPTERS[kId];
    if (!adapter) continue;

    console.log(`\n[${adapter.name} v${adapter.version}]`);
    const footprint = adapter.measureFootprint();
    const cold = await runColdStarts(adapter, opts.runs, opts.maxSceneSeconds);
    console.log(
      `  Footprint: wasm=${footprint.wasm.rawKB} KB (${footprint.wasm.brotliKB} KB br) | ` +
      `total=${footprint.total.rawKB} KB (${footprint.total.brotliKB} KB br) | ` +
      `cold-start med=${cold.initMs.median.toFixed(2)} ms p95=${cold.initMs.p95.toFixed(2)} ms (n=${cold.initMs.n})`
    );

    const sceneResults = {};
    for (const sc of results.scenes) {
      const sr = await runSceneBench(adapter, sc, opts.runs, opts.warmup, opts.maxSceneSeconds);
      sceneResults[sc.id] = sr;
      if (sr.unsupported) {
        console.log(`  ${sc.id}: N/A (${sr.reason})`);
      } else {
        console.log(
          `  ${sc.id}: med=${sr.latencyMs.median.toFixed(2)} ms p95=${sr.latencyMs.p95.toFixed(2)} ms (n=${sr.latencyMs.n}) | ` +
          `mem=${sr.peakMemoryMB} MB | volErr=${sr.volumeErrorPct?.toFixed(3)}% | areaErr=${sr.areaErrorPct?.toFixed(3)}%`
        );
      }
    }

    results.kernels[kId] = {
      id: adapter.id,
      name: adapter.name,
      version: adapter.version,
      footprint,
      coldStart: cold,
      scenes: sceneResults,
    };
  }

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(results, null, 2));
  console.log(`\nWrote Node benchmark results to ${opts.out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
