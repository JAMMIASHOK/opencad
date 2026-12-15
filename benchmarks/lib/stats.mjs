import fs from 'node:fs';
import zlib from 'node:zlib';

/**
 * Exact quantile (linear interpolation) on a pre-sorted ascending array.
 */
export function percentile(sorted, p) {
  if (!sorted || sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (1 - (idx - lo)) + sorted[hi] * (idx - lo);
}

/**
 * Summarize numeric samples (ms or MB) with median, p95, min, max, and sample count n.
 */
export function summarize(samples) {
  const valid = samples.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

/**
 * Compute exact closed-mesh volume (signed tetrahedra) and surface area (mm^2)
 * from flat Float32Array/Float64Array positions and Uint32Array/Int32Array triangle indices.
 */
export function measureMeshMetrics(positions, indices) {
  const triCount = Math.floor(indices.length / 3);
  const vertexCount = Math.floor(positions.length / 3);
  let vol6 = 0.0;
  let area2 = 0.0;

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3 + 0] * 3;
    const i1 = indices[t * 3 + 1] * 3;
    const i2 = indices[t * 3 + 2] * 3;

    const x0 = positions[i0], y0 = positions[i0 + 1], z0 = positions[i0 + 2];
    const x1 = positions[i1], y1 = positions[i1 + 1], z1 = positions[i1 + 2];
    const x2 = positions[i2], y2 = positions[i2 + 1], z2 = positions[i2 + 2];

    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
    const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    area2 += Math.hypot(cx, cy, cz);

    vol6 +=
      x0 * (y1 * z2 - y2 * z1) -
      y0 * (x1 * z2 - x2 * z1) +
      z0 * (x1 * y2 - x2 * y1);
  }

  return {
    vertexCount,
    triangleCount: triCount,
    volume: Math.abs(vol6) / 6.0,
    surfaceArea: area2 * 0.5,
  };
}

/**
 * Parse a Binary or ASCII STL buffer into { positions, indices } and return metrics.
 */
export function measureStlBuffer(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let isAscii = false;
  if (u8.byteLength >= 84) {
    const prefix = Buffer.from(u8.subarray(0, 6)).toString('ascii').toLowerCase();
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const triCount = dv.getUint32(80, true);
    if (prefix.startsWith('solid') && 84 + triCount * 50 !== u8.byteLength) {
      isAscii = true;
    }
  } else {
    isAscii = true;
  }

  if (isAscii) {
    const text = new TextDecoder().decode(u8);
    const pts = [];
    for (const line of text.split(/\r?\n/)) {
      const m = line.trim().match(/^vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)$/);
      if (m) {
        pts.push(Number(m[1]), Number(m[2]), Number(m[3]));
      }
    }
    const triCount = Math.floor(pts.length / 9);
    const positions = new Float64Array(pts.slice(0, triCount * 9));
    const indices = new Uint32Array(triCount * 3);
    for (let i = 0; i < indices.length; i++) indices[i] = i;
    return measureMeshMetrics(positions, indices);
  }

  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const triCount = dv.getUint32(80, true);
  const positions = new Float32Array(triCount * 9);
  const indices = new Uint32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const off = 84 + t * 50 + 12;
    for (let k = 0; k < 9; k++) {
      positions[t * 9 + k] = dv.getFloat32(off + k * 4, true);
    }
    indices[t * 3 + 0] = t * 3 + 0;
    indices[t * 3 + 1] = t * 3 + 1;
    indices[t * 3 + 2] = t * 3 + 2;
  }
  return measureMeshMetrics(positions, indices);
}

const footprintFileCache = new Map();

/**
 * Measure total uncompressed, Brotli-6, and Gzip-9 footprint across WASM + JS glue files.
 */
export function measureFilesFootprint(filePaths) {
  let rawBytes = 0;
  let brotliBytes = 0;
  let gzipBytes = 0;
  const files = [];

  for (const p of filePaths) {
    if (!fs.existsSync(p)) continue;
    const st = fs.statSync(p);
    const cacheKey = `${p}:${st.size}:${st.mtimeMs}`;
    let entry = footprintFileCache.get(cacheKey);
    if (!entry) {
      const raw = fs.readFileSync(p);
      const br = zlib.brotliCompressSync(raw, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
      });
      const gz = zlib.gzipSync(raw, { level: 9 });
      entry = {
        path: p,
        rawBytes: raw.length,
        brotliBytes: br.length,
        gzipBytes: gz.length,
      };
      footprintFileCache.set(cacheKey, entry);
    }
    rawBytes += entry.rawBytes;
    brotliBytes += entry.brotliBytes;
    gzipBytes += entry.gzipBytes;
    files.push(entry);
  }

  return {
    rawBytes,
    rawKB: +(rawBytes / 1024).toFixed(2),
    brotliBytes,
    brotliKB: +(brotliBytes / 1024).toFixed(2),
    gzipBytes,
    gzipKB: +(gzipBytes / 1024).toFixed(2),
    files,
  };
}

export function relativeErrorPct(measured, expected) {
  if (typeof measured !== 'number' || !Number.isFinite(measured) || !expected || expected <= 0) {
    return null;
  }
  return (Math.abs(measured - expected) / expected) * 100.0;
}
