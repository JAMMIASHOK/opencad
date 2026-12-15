import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { measureFilesFootprint, measureMeshMetrics } from '../lib/stats.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const wasmPath = path.join(repoRoot, 'kernel-zig', 'zig-out', 'bin', 'cad_kernel.wasm');
const glueFiles = [
  path.join(repoRoot, 'packages', 'core-sdk', 'dist', 'index.js'),
  path.join(repoRoot, 'packages', 'core-sdk', 'dist', 'cdml.js'),
  path.join(repoRoot, 'packages', 'core-sdk', 'dist', 'loader.js'),
  path.join(repoRoot, 'packages', 'core-sdk', 'dist', 'kernel.js'),
];

const sceneXmlCache = new Map();
function getSceneXml(sceneId) {
  if (!sceneXmlCache.has(sceneId)) {
    sceneXmlCache.set(sceneId, fs.readFileSync(path.join(__dirname, '..', 'scenes', `${sceneId}.cdml`), 'utf8'));
  }
  return sceneXmlCache.get(sceneId);
}

function writeFieldAbiV1(memory) {
  const gx = 32, gy = 20, gz = 16;
  const minX = -2, minY = -2, minZ = -2;
  const maxX = 82, maxY = 52, maxZ = 42;
  const FIELD_BASE = 0x1F0000;
  const PAYLOAD_OFF = 64;

  const dv = new DataView(memory.buffer, FIELD_BASE, PAYLOAD_OFF);
  dv.setUint32(0x00, 0x4446434F, true); // "OCFD"
  dv.setUint16(0x04, 1, true);          // version 1
  dv.setUint16(0x06, 1, true);          // dtype = float64
  dv.setUint32(0x08, gx, true);
  dv.setUint32(0x0C, gy, true);
  dv.setUint32(0x10, gz, true);
  dv.setUint32(0x14, PAYLOAD_OFF, true);
  dv.setUint32(0x18, 0x01, true);       // HAS_BBOX
  dv.setFloat32(0x20, minX, true);
  dv.setFloat32(0x24, minY, true);
  dv.setFloat32(0x28, minZ, true);
  dv.setFloat32(0x2C, maxX, true);
  dv.setFloat32(0x30, maxY, true);
  dv.setFloat32(0x34, maxZ, true);
  dv.setUint32(0x38, 0, true);
  dv.setUint32(0x3C, 0, true);

  const count = gx * gy * gz;
  const grid = new Float64Array(memory.buffer, FIELD_BASE + PAYLOAD_OFF, count);
  for (let iz = 0; iz < gz; iz++) {
    for (let iy = 0; iy < gy; iy++) {
      for (let ix = 0; ix < gx; ix++) {
        const x = minX + ((maxX - minX) * ix) / (gx - 1);
        const f = 0.4 + 0.6 * Math.min(1.0, Math.max(0.0, x / 80.0));
        grid[(iz * gy + iy) * gx + ix] = f;
      }
    }
  }

  dv.setUint32(0x18, 0x03, true); // HAS_BBOX | READY
  if (memory.buffer instanceof SharedArrayBuffer) {
    Atomics.add(new Int32Array(memory.buffer), (FIELD_BASE + 0x1C) >> 2, 1);
  }
}

export const opencadAdapter = {
  id: 'opencad',
  name: 'OpenCAD (Zig/WASM)',
  version: '0.1.0',
  browserSupported: true,

  measureFootprint() {
    const wasmStat = measureFilesFootprint([wasmPath]);
    const totalStat = measureFilesFootprint([wasmPath, ...glueFiles]);
    return { wasm: wasmStat, total: totalStat };
  },

  async coldStartInit() {
    const wasmBytes = fs.readFileSync(wasmPath);
    const t0 = performance.now();
    const memory = new WebAssembly.Memory({ initial: 128, maximum: 4096, shared: true });
    const { instance } = await WebAssembly.instantiate(wasmBytes, {
      env: { memory },
      opencad: {
        field_alloc: () => 0,
        field_eval_scalar: () => 0.0,
        field_eval_vec3: () => {},
        cmd_write: () => {},
      },
    });
    instance.exports.kernel_init();
    const dt = performance.now() - t0;
    return { elapsedMs: dt, memoryMB: memory.buffer.byteLength / 1048576 };
  },

  async createInstance() {
    const wasmBytes = fs.readFileSync(wasmPath);
    const wasmModule = await WebAssembly.compile(wasmBytes);
    const memory = new WebAssembly.Memory({ initial: 128, maximum: 4096, shared: true });
    const instance = await WebAssembly.instantiate(wasmModule, {
      env: { memory },
      opencad: {
        field_alloc: () => 0,
        field_eval_scalar: () => 0.0,
        field_eval_vec3: () => {},
        cmd_write: () => {},
      },
    });
    const api = instance.exports;
    api.kernel_init();
    return { api, memory, wasmModule };
  },

  async evaluateScene(ctx, sceneId) {
    const { api, memory } = ctx;
    const xml = getSceneXml(sceneId);
    if (sceneId === 'S5_FieldCoupled') {
      writeFieldAbiV1(memory);
    } else {
      new Uint32Array(memory.buffer, 0x1F0000, 1)[0] = 0;
    }

    const bytes = Buffer.from(xml, 'utf8');
    const docPtr = 0x5A0000;
    new Uint8Array(memory.buffer, docPtr, bytes.length).set(bytes);

    const t0 = performance.now();
    const status = Number(api.cdml_eval_document(docPtr, bytes.length));
    const dt = performance.now() - t0;

    if (status !== 0) {
      let diag = '';
      const dPtr = Number(api.get_string_ptr());
      const dLen = Number(api.get_string_len());
      if (dPtr && dLen > 0) diag = new TextDecoder().decode(new Uint8Array(memory.buffer, dPtr, dLen).slice());
      throw new Error(`OpenCAD failed ${sceneId} status=0x${status.toString(16)}: ${diag}`);
    }

    const hdr = new DataView(memory.buffer, 0x0F0000, 128);
    const vCount = hdr.getUint32(0x04, true);
    const tCount = hdr.getUint32(0x08, true);
    const posOff = hdr.getUint32(0x0C, true);
    const idxOff = hdr.getUint32(0x14, true);

    const positions = new Float32Array(memory.buffer, posOff, vCount * 3);
    const indices = new Uint32Array(memory.buffer, idxOff, tCount * 3);
    const metrics = measureMeshMetrics(positions, indices);

    return {
      elapsedMs: dt,
      peakMemoryMB: memory.buffer.byteLength / 1048576,
      vertexCount: metrics.vertexCount,
      triangleCount: metrics.triangleCount,
      volume: metrics.volume,
      surfaceArea: metrics.surfaceArea,
    };
  },

  disposeInstance(_ctx) {},
};
