import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { measureFilesFootprint, measureMeshMetrics } from '../lib/stats.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mfdDir = path.resolve(__dirname, '..', 'node_modules', 'manifold-3d');
const pkgJson = JSON.parse(fs.readFileSync(path.join(mfdDir, 'package.json'), 'utf8'));
const wasmPath = path.join(mfdDir, 'manifold.wasm');
const jsPath = path.join(mfdDir, 'manifold.js');

function buildHelixMesh(mod, coilR = 12.0, wireR = 1.2, pitch = 8.0, turns = 6, segU = 144, segV = 32) {
  const numRings = segU + 1;
  const vertProps = new Float32Array(numRings * segV * 3);
  const triVerts = new Uint32Array(segU * segV * 6 + (segV - 2) * 6);

  const b = pitch / (2 * Math.PI);
  for (let i = 0; i < numRings; i++) {
    const theta = (2 * Math.PI * turns * i) / segU;
    const cx = coilR * Math.cos(theta);
    const cy = coilR * Math.sin(theta);
    const cz = b * theta;

    // Frenet-Serret tangent T, normal N, binormal B of helix
    const speed = Math.hypot(coilR, b);
    const tx = (-coilR * Math.sin(theta)) / speed;
    const ty = (coilR * Math.cos(theta)) / speed;
    const tz = b / speed;
    const nx = -Math.cos(theta);
    const ny = -Math.sin(theta);
    const nz = 0;
    const bx = ty * nz - tz * ny;
    const by = tz * nx - tx * nz;
    const bz = tx * ny - ty * nx;

    for (let j = 0; j < segV; j++) {
      const phi = (2 * Math.PI * j) / segV;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const idx = (i * segV + j) * 3;
      vertProps[idx + 0] = cx + wireR * (cp * nx + sp * bx);
      vertProps[idx + 1] = cy + wireR * (cp * ny + sp * by);
      vertProps[idx + 2] = cz + wireR * (cp * nz + sp * bz);
    }
  }

  let k = 0;
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const jn = (j + 1) % segV;
      const v00 = i * segV + j;
      const v01 = i * segV + jn;
      const v10 = (i + 1) * segV + j;
      const v11 = (i + 1) * segV + jn;
      triVerts[k++] = v00; triVerts[k++] = v01; triVerts[k++] = v11;
      triVerts[k++] = v00; triVerts[k++] = v11; triVerts[k++] = v10;
    }
  }

  // Start & end caps
  for (let j = 1; j < segV - 1; j++) {
    triVerts[k++] = 0;
    triVerts[k++] = j + 1;
    triVerts[k++] = j;
  }
  const lastBase = segU * segV;
  for (let j = 1; j < segV - 1; j++) {
    triVerts[k++] = lastBase;
    triVerts[k++] = lastBase + j;
    triVerts[k++] = lastBase + j + 1;
  }

  const mesh = new mod.Mesh({ numProp: 3, vertProperties: vertProps, triVerts });
  mesh.merge();
  return new mod.Manifold(mesh);
}

async function instantiateManifoldCaptured(wasmBinary) {
  const mInit = (await import(jsPath)).default;
  let memRef = null;
  const mod = await mInit({
    wasmBinary,
    instantiateWasm(imports, cb) {
      WebAssembly.instantiate(wasmBinary, imports).then((res) => {
        const inst = res.instance ?? res;
        if (inst?.exports) {
          for (const val of Object.values(inst.exports)) {
            if (val instanceof WebAssembly.Memory) {
              memRef = val;
              break;
            }
          }
        }
        cb(inst);
      });
      return {};
    },
  });
  mod.setup();
  return { mod, memRef };
}

export const manifoldAdapter = {
  id: 'manifold',
  name: 'Manifold (C++/WASM)',
  version: pkgJson.version,
  browserSupported: true,

  measureFootprint() {
    return {
      wasm: measureFilesFootprint([wasmPath]),
      total: measureFilesFootprint([wasmPath, jsPath]),
    };
  },

  async coldStartInit() {
    const wasmBinary = fs.readFileSync(wasmPath);
    const t0 = performance.now();
    const { mod, memRef } = await instantiateManifoldCaptured(wasmBinary);
    const dt = performance.now() - t0;
    const bytes = memRef ? memRef.buffer.byteLength : mod.HEAPU8?.byteLength;
    return {
      elapsedMs: dt,
      memoryMB: bytes ? bytes / 1048576 : null,
    };
  },

  async createInstance() {
    const wasmBinary = fs.readFileSync(wasmPath);
    return instantiateManifoldCaptured(wasmBinary);
  },

  async evaluateScene(ctx, sceneId) {
    const { mod, memRef } = ctx;
    const { Manifold, CrossSection } = mod;

    if (sceneId === 'S5_FieldCoupled') {
      return {
        unsupported: true,
        reason: 'No bidirectional shared-memory scalar field ABI',
      };
    }

    const t0 = performance.now();
    let result;
    const toDelete = [];
    const track = (obj) => {
      toDelete.push(obj);
      return obj;
    };

    try {
      if (sceneId === 'S1_PrimBoolean') {
        const p1 = track(Manifold.cube([100, 60, 12], false).translate([-50, -30, 0]));
        const p2 = track(Manifold.cylinder(10, 10, 10, 64, false).translate([-30, 0, 10]));
        const p3 = track(Manifold.cylinder(10, 10, 10, 64, false).translate([30, 0, 10]));
        const p4 = track(Manifold.cube([30, 6, 8], false).translate([-15, 15, 10]));
        const p5 = track(Manifold.cube([30, 6, 8], false).translate([-15, -21, 10]));
        const p6 = track(Manifold.sphere(8, 48).translate([0, 0, 12]));

        // Torus R=11.5, r=2.5 around (0,0,12)
        const torCross = track(CrossSection.circle(2.5, 48).translate([11.5, 0]));
        const p7 = track(torCross.revolve(64).translate([0, 0, 12]));

        const h8 = track(Manifold.cylinder(14, 4, 4, 48, false).translate([-40, -20, -1]));
        const h9 = track(Manifold.cylinder(14, 4, 4, 48, false).translate([40, -20, -1]));
        const h10 = track(Manifold.cylinder(14, 4, 4, 48, false).translate([40, 20, -1]));
        const h11 = track(Manifold.cylinder(14, 4, 4, 48, false).translate([-40, 20, -1]));
        const h12 = track(Manifold.cylinder(7, 5, 5, 48, false).translate([0, 0, -1]));

        const united = track(Manifold.union([p1, p2, p3, p4, p5, p6, p7]));
        const holes = track(Manifold.union([h8, h9, h10, h11, h12]));
        result = track(united.subtract(holes));
      } else if (sceneId === 'S2_ParamBracket') {
        // Exact fillet equivalent via Minkowski sum/difference or corner arc CrossSection
        // 5 convex r=3 corners, 1 concave r=3 corner at (12, 38)
        const r = 3;
        const pts = [];
        const arc = (cx, cy, a0, a1, n = 12) => {
          for (let i = 0; i <= n; i++) {
            const a = a0 + ((a1 - a0) * i) / n;
            pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
          }
        };
        arc(r, r, Math.PI, 1.5 * Math.PI);
        arc(12 - r, r, 1.5 * Math.PI, 2.0 * Math.PI);
        arc(12 + r, 38 - r, Math.PI, 0.5 * Math.PI); // concave fillet center at (15, 35) -> wait (12+r, 38-r) swept from pi to pi/2!
        arc(80 - r, 38 + r, 1.5 * Math.PI, 2.0 * Math.PI);
        arc(80 - r, 50 - r, 0, 0.5 * Math.PI);
        arc(r, 50 - r, 0.5 * Math.PI, Math.PI);

        const cs = track(new CrossSection([pts]));
        const body = track(cs.extrude(40));

        // 4 bolt holes
        const hy1 = track(Manifold.cylinder(16, 4, 4, 48, false).rotate([-90, 0, 0]).translate([36, 36, 20]));
        const hy2 = track(Manifold.cylinder(16, 4, 4, 48, false).rotate([-90, 0, 0]).translate([62, 36, 20]));
        const hx1 = track(Manifold.cylinder(16, 4, 4, 48, false).rotate([0, 90, 0]).translate([-2, 14, 12]));
        const hx2 = track(Manifold.cylinder(16, 4, 4, 48, false).rotate([0, 90, 0]).translate([-2, 28, 28]));
        const holes = track(Manifold.union([hy1, hy2, hx1, hx2]));
        result = track(body.subtract(holes));
      } else if (sceneId === 'S3_HelicalCoil') {
        result = track(buildHelixMesh(mod, 12.0, 1.2, 8.0, 6));
      } else if (sceneId === 'S4_ImplicitTPMS') {
        const w = (2.0 * Math.PI) / 16.0;
        const halfBand = 0.5 * w * 1.6;
        // Negate SDF because Manifold.levelSet treats values > level (0) as inside
        const sdf = ([x, y, z]) => {
          const g = Math.cos(w * x) * Math.sin(w * y) + Math.cos(w * y) * Math.sin(w * z) + Math.cos(w * z) * Math.sin(w * x);
          const dGyr = Math.sqrt(g * g + 1e-8) - halfBand;
          const dCyl = Math.hypot(x, y) - 16.0;
          const dZ = Math.max(-z, z - 32.0);
          return -Math.max(dGyr, dCyl, dZ);
        };
        result = track(Manifold.levelSet(sdf, { min: [-17, -17, -1], max: [17, 17, 33] }, 0.53125, 0));
      } else {
        throw new Error(`Unknown scene ${sceneId}`);
      }

      const mesh = result.getMesh();
      const dt = performance.now() - t0;
      const metrics = measureMeshMetrics(mesh.vertProperties, mesh.triVerts);
      const volume = typeof result.volume === 'function' ? result.volume() : metrics.volume;
      const surfaceArea = typeof result.surfaceArea === 'function' ? result.surfaceArea() : metrics.surfaceArea;

      const peakBytes = memRef ? memRef.buffer.byteLength : mod.HEAPU8?.byteLength;
      return {
        elapsedMs: dt,
        peakMemoryMB: peakBytes ? peakBytes / 1048576 : null,
        vertexCount: metrics.vertexCount,
        triangleCount: metrics.triangleCount,
        volume,
        surfaceArea,
      };
    } finally {
      for (let i = toDelete.length - 1; i >= 0; i--) {
        try { toDelete[i].delete(); } catch {}
      }
    }
  },

  disposeInstance(_ctx) {},
};
