#!/usr/bin/env node
/**
 * OpenCAD CLI (`opencad export <input.cdml> --format <stl|step> [--ascii] [-o <out>] [--check-manifold]`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { exportCDML } from '../dist/index.js';

function printUsage() {
  console.error(`Usage:
  opencad export <input.cdml> --format <stl|step> [--ascii] [-o <output>] [--check-manifold]

Options:
  --format, -f       Output format: stl | step (required)
  --ascii            Emit ASCII STL instead of Binary STL (only with --format stl)
  -o, --output       Output file path (defaults to <input>.<stl|step>; use '-' for stdout)
  --check-manifold   Validate exported STL manifoldness (0 open/non-manifold edges, 0 degenerate facets)
  -h, --help         Show this help message`);
}

function collectImports(xmlStr, baseDir, seen = new Set()) {
  const importsMap = {};
  for (const m of xmlStr.matchAll(/<import\s+[^>]*src=["']([^"']+)["']/g)) {
    const relSrc = m[1];
    if (seen.has(relSrc)) continue;
    seen.add(relSrc);
    const fullPath = path.resolve(baseDir, relSrc);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      importsMap[relSrc] = content;
      Object.assign(importsMap, collectImports(content, path.dirname(fullPath), seen));
    }
  }
  return importsMap;
}

function checkStlManifold(buf, isAscii) {
  const edgeMap = new Map();
  const addEdge = (a, b) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    edgeMap.set(key, (edgeMap.get(key) ?? 0) + 1);
  };
  const qKey = (x, y, z) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

  let triCount = 0;
  let degenerateCount = 0;
  let volume6 = 0;

  const processTri = (p0, p1, p2) => {
    triCount++;
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (Math.hypot(cx, cy, cz) < 1e-12) degenerateCount++;
    volume6 +=
      p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) -
      p0[1] * (p1[0] * p2[2] - p1[2] * p2[0]) +
      p0[2] * (p1[0] * p2[1] - p1[1] * p2[0]);
    const k0 = qKey(p0[0], p0[1], p0[2]);
    const k1 = qKey(p1[0], p1[1], p1[2]);
    const k2 = qKey(p2[0], p2[1], p2[2]);
    addEdge(k0, k1);
    addEdge(k1, k2);
    addEdge(k2, k0);
  };

  if (isAscii) {
    const txt = new TextDecoder().decode(buf);
    const verts = [];
    for (const line of txt.split(/\r?\n/)) {
      const m = line.trim().match(/^vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)$/);
      if (m) {
        verts.push([Number(m[1]), Number(m[2]), Number(m[3])]);
        if (verts.length === 3) {
          processTri(verts[0], verts[1], verts[2]);
          verts.length = 0;
        }
      }
    }
  } else {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const declared = dv.getUint32(80, true);
    for (let i = 0; i < declared; i++) {
      const off = 84 + i * 50;
      const p0 = [dv.getFloat32(off + 12, true), dv.getFloat32(off + 16, true), dv.getFloat32(off + 20, true)];
      const p1 = [dv.getFloat32(off + 24, true), dv.getFloat32(off + 28, true), dv.getFloat32(off + 32, true)];
      const p2 = [dv.getFloat32(off + 36, true), dv.getFloat32(off + 40, true), dv.getFloat32(off + 44, true)];
      processTri(p0, p1, p2);
    }
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const cnt of edgeMap.values()) {
    if (cnt === 1) openEdges++;
    else if (cnt > 2) nonManifoldEdges++;
  }
  return {
    triCount,
    degenerateCount,
    openEdges,
    nonManifoldEdges,
    volume: volume6 / 6.0,
    manifold: degenerateCount === 0 && openEdges === 0 && nonManifoldEdges === 0,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    printUsage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  const subcmd = args[0];
  if (subcmd !== 'export') {
    console.error(`Unknown subcommand "${subcmd}". Expected "export".`);
    printUsage();
    process.exit(1);
  }

  let inputPath = null;
  let format = null;
  let ascii = false;
  let outPath = null;
  let checkManifold = false;

  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '--format' || a === '-f') {
      format = (args[++i] || '').toLowerCase();
    } else if (a === '--ascii') {
      ascii = true;
    } else if (a === '-o' || a === '--output') {
      outPath = args[++i];
    } else if (a === '--check-manifold') {
      checkManifold = true;
    } else if (a === '-h' || a === '--help') {
      printUsage();
      process.exit(0);
    } else if (!a.startsWith('-') && !inputPath) {
      inputPath = a;
    } else {
      console.error(`Unexpected argument: ${a}`);
      process.exit(1);
    }
  }

  if (!inputPath || (format !== 'stl' && format !== 'step')) {
    console.error('Missing <input.cdml> or valid --format <stl|step>.');
    printUsage();
    process.exit(1);
  }

  const absInput = path.resolve(inputPath);
  const xmlStr = fs.readFileSync(absInput, 'utf8');
  const importsMap = collectImports(xmlStr, path.dirname(absInput));

  const res = await exportCDML(xmlStr, { format, ascii, importsMap });
  if (res.status !== 0) {
    console.error(`OpenCAD export failed (status=0x${res.status.toString(16)}): ${res.diagnostic}`);
    process.exit(2);
  }

  const targetOut = outPath || absInput.replace(/\.(cdml|cdmlc|xml)$/i, '') + '.' + format;

  if (format === 'step') {
    const stepStr = res.toStep();
    if (!stepStr || stepStr.length === 0) {
      console.error('STEP export buffer is empty.');
      process.exit(2);
    }
    if (targetOut === '-') {
      process.stdout.write(stepStr);
    } else {
      fs.mkdirSync(path.dirname(path.resolve(targetOut)), { recursive: true });
      fs.writeFileSync(targetOut, stepStr, 'utf8');
    }
    const probeObj = Object.fromEntries(res.probes.entries());
    if (targetOut !== '-') {
      console.log(JSON.stringify({
        ok: true,
        format: 'step',
        output: targetOut,
        bytes: Buffer.byteLength(stepStr, 'utf8'),
        vertices: res.vertexCount,
        triangles: res.triangleCount,
        probes: probeObj,
      }));
    }
  } else {
    const stlBytes = res.toStl();
    if (!stlBytes || stlBytes.length === 0) {
      console.error('STL export buffer is empty.');
      process.exit(2);
    }
    const mInfo = checkManifold ? checkStlManifold(stlBytes, ascii) : null;
    if (targetOut === '-') {
      process.stdout.write(Buffer.from(stlBytes));
    } else {
      fs.mkdirSync(path.dirname(path.resolve(targetOut)), { recursive: true });
      fs.writeFileSync(targetOut, Buffer.from(stlBytes));
    }
    const probeObj = Object.fromEntries(res.probes.entries());
    if (targetOut !== '-') {
      console.log(JSON.stringify({
        ok: !mInfo || mInfo.manifold,
        format: ascii ? 'stl-ascii' : 'stl-binary',
        output: targetOut,
        bytes: stlBytes.byteLength,
        vertices: res.vertexCount,
        triangles: res.triangleCount,
        probes: probeObj,
        manifold: mInfo,
      }));
    }
    if (mInfo && !mInfo.manifold) {
      console.error('FAIL: Exported STL failed --check-manifold verification.');
      process.exit(3);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
