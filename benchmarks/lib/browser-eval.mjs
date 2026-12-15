/**
 * Browser-side evaluation harness executed inside headless Chromium via Playwright.
 * Loaded over local HTTP with COOP/COEP headers so SharedArrayBuffer & WebAssembly.instantiateStreaming work.
 */

export function summarizeSamples(samples) {
  const valid = samples.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const pct = (p) => {
    if (valid.length === 1) return valid[0];
    const idx = (valid.length - 1) * p;
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    return lo === hi ? valid[lo] : valid[lo] * (1 - (idx - lo)) + valid[hi] * (idx - lo);
  };
  return { n: valid.length, median: pct(0.5), p95: pct(0.95), min: valid[0], max: valid[valid.length - 1] };
}

function measureMesh(positions, indices) {
  const triCount = Math.floor(indices.length / 3);
  const vertexCount = Math.floor(positions.length / 3);
  let vol6 = 0.0, area2 = 0.0;
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3] * 3, i1 = indices[t * 3 + 1] * 3, i2 = indices[t * 3 + 2] * 3;
    const x0 = positions[i0], y0 = positions[i0 + 1], z0 = positions[i0 + 2];
    const x1 = positions[i1], y1 = positions[i1 + 1], z1 = positions[i1 + 2];
    const x2 = positions[i2], y2 = positions[i2 + 1], z2 = positions[i2 + 2];
    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
    const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
    area2 += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    vol6 += x0 * (y1 * z2 - y2 * z1) - y0 * (x1 * z2 - x2 * z1) + z0 * (x1 * y2 - x2 * y1);
  }
  return { vertexCount, triangleCount: triCount, volume: Math.abs(vol6) / 6.0, surfaceArea: area2 * 0.5 };
}

function writeFieldAbiV1Browser(memory) {
  const gx = 32, gy = 20, gz = 16;
  const minX = -2, minY = -2, minZ = -2, maxX = 82, maxY = 52, maxZ = 42;
  const FIELD_BASE = 0x1F0000, PAYLOAD_OFF = 64;
  const dv = new DataView(memory.buffer, FIELD_BASE, PAYLOAD_OFF);
  dv.setUint32(0x00, 0x4446434F, true);
  dv.setUint16(0x04, 1, true);
  dv.setUint16(0x06, 1, true);
  dv.setUint32(0x08, gx, true);
  dv.setUint32(0x0C, gy, true);
  dv.setUint32(0x10, gz, true);
  dv.setUint32(0x14, PAYLOAD_OFF, true);
  dv.setUint32(0x18, 0x01, true);
  dv.setFloat32(0x20, minX, true); dv.setFloat32(0x24, minY, true); dv.setFloat32(0x28, minZ, true);
  dv.setFloat32(0x2C, maxX, true); dv.setFloat32(0x30, maxY, true); dv.setFloat32(0x34, maxZ, true);
  const grid = new Float64Array(memory.buffer, FIELD_BASE + PAYLOAD_OFF, gx * gy * gz);
  for (let iz = 0; iz < gz; iz++) {
    for (let iy = 0; iy < gy; iy++) {
      for (let ix = 0; ix < gx; ix++) {
        const x = minX + ((maxX - minX) * ix) / (gx - 1);
        grid[(iz * gy + iy) * gx + ix] = 0.4 + 0.6 * Math.min(1.0, Math.max(0.0, x / 80.0));
      }
    }
  }
  dv.setUint32(0x18, 0x03, true);
  if (typeof SharedArrayBuffer !== 'undefined' && memory.buffer instanceof SharedArrayBuffer) {
    Atomics.add(new Int32Array(memory.buffer), (FIELD_BASE + 0x1C) >> 2, 1);
  }
}

export async function runBrowserBench({ runs, warmup, maxSceneSeconds, scenesXml, manifest }) {
  const ocadUrl = '/kernel-zig/zig-out/bin/cad_kernel.wasm';
  const mfdJsUrl = '/benchmarks/node_modules/manifold-3d/manifold.js';
  const mfdWasmUrl = '/benchmarks/node_modules/manifold-3d/manifold.wasm';
  const occWasmUrl = '/benchmarks/node_modules/opencascade.js/dist/opencascade.wasm.wasm';

  const relErr = (m, exp) => (exp > 0 && Number.isFinite(m) ? (Math.abs(m - exp) / exp) * 100.0 : null);
  const out = { kernels: {} };

  // 1. OpenCAD (WebAssembly.instantiateStreaming + SharedArrayBuffer + S1..S5)
  {
    const coldTimes = [];
    let coldMem = 0;
    const t0C = performance.now();
    for (let i = 0; i < runs; i++) {
      const mem = new WebAssembly.Memory({ initial: 128, maximum: 4096, shared: true });
      const ts = performance.now();
      const { instance } = await WebAssembly.instantiateStreaming(fetch(ocadUrl, { cache: 'no-store' }), {
        env: { memory: mem },
        opencad: { field_alloc: () => 0, field_eval_scalar: () => 0, field_eval_vec3: () => {}, cmd_write: () => {} },
      });
      instance.exports.kernel_init();
      coldTimes.push(performance.now() - ts);
      coldMem = Math.max(coldMem, mem.buffer.byteLength / 1048576);
      if (i >= 4 && (performance.now() - t0C) / 1000.0 >= maxSceneSeconds) break;
    }

    const modResp = await WebAssembly.compileStreaming(fetch(ocadUrl));
    const sceneRes = {};
    const enc = new TextEncoder();

    for (const sc of manifest.scenes) {
      const memory = new WebAssembly.Memory({ initial: 128, maximum: 4096, shared: true });
      const instance = await WebAssembly.instantiate(modResp, {
        env: { memory },
        opencad: { field_alloc: () => 0, field_eval_scalar: () => 0, field_eval_vec3: () => {}, cmd_write: () => {} },
      });
      const api = instance.exports;
      api.kernel_init();
      const xmlBytes = enc.encode(scenesXml[sc.id]);

      const evalOnce = () => {
        if (sc.id === 'S5_FieldCoupled') writeFieldAbiV1Browser(memory);
        else new Uint32Array(memory.buffer, 0x1F0000, 1)[0] = 0;
        new Uint8Array(memory.buffer, 0x5A0000, xmlBytes.length).set(xmlBytes);
        const t0 = performance.now();
        const st = Number(api.cdml_eval_document(0x5A0000, xmlBytes.length));
        const dt = performance.now() - t0;
        if (st !== 0) throw new Error(`OpenCAD browser failed ${sc.id}: status=${st}`);
        const hdr = new DataView(memory.buffer, 0x0F0000, 128);
        const vc = hdr.getUint32(0x04, true), tc = hdr.getUint32(0x08, true);
        const po = hdr.getUint32(0x0C, true), io = hdr.getUint32(0x14, true);
        const m = measureMesh(new Float32Array(memory.buffer, po, vc * 3), new Uint32Array(memory.buffer, io, tc * 3));
        return { dt, memMB: memory.buffer.byteLength / 1048576, ...m };
      };

      const first = evalOnce();
      const warmCnt = first.dt > 2000 ? Math.min(1, warmup) : warmup;
      for (let w = 0; w < warmCnt - 1; w++) evalOnce();

      const times = [];
      let peakMem = first.memMB, last = first;
      const tStart = performance.now();
      for (let i = 0; i < runs; i++) {
        const r = evalOnce();
        times.push(r.dt);
        if (r.memMB > peakMem) peakMem = r.memMB;
        last = r;
        if (i >= 4 && (performance.now() - tStart) / 1000.0 >= maxSceneSeconds) break;
      }

      sceneRes[sc.id] = {
        unsupported: false,
        latencyMs: summarizeSamples(times),
        peakMemoryMB: +peakMem.toFixed(2),
        vertexCount: last.vertexCount,
        triangleCount: last.triangleCount,
        measuredVolumeMm3: +last.volume.toFixed(4),
        measuredAreaMm2: +last.surfaceArea.toFixed(4),
        volumeErrorPct: relErr(last.volume, sc.analytical.volume_mm3),
        areaErrorPct: relErr(last.surfaceArea, sc.analytical.surface_area_mm2),
      };
    }

    out.kernels.opencad = {
      coldStart: { initMs: summarizeSamples(coldTimes), initMemoryMB: coldMem },
      scenes: sceneRes,
    };
  }

  // 2. Manifold (WebAssembly.instantiateStreaming + S1..S4)
  {
    const mInit = (await import(mfdJsUrl)).default;
    const initStreamingManifold = async () => {
      let memRef = null;
      const mod = await mInit({
        instantiateWasm(imports, cb) {
          WebAssembly.instantiateStreaming(fetch(mfdWasmUrl, { cache: 'no-store' }), imports).then((res) => {
            const inst = res.instance ?? res;
            for (const v of Object.values(inst.exports)) {
              if (v instanceof WebAssembly.Memory) { memRef = v; break; }
            }
            cb(inst);
          });
          return {};
        },
      });
      mod.setup();
      return { mod, memRef };
    };

    const coldTimes = [];
    let coldMem = 0;
    const t0C = performance.now();
    for (let i = 0; i < runs; i++) {
      const ts = performance.now();
      const { memRef } = await initStreamingManifold();
      coldTimes.push(performance.now() - ts);
      if (memRef) coldMem = Math.max(coldMem, memRef.buffer.byteLength / 1048576);
      if (i >= 4 && (performance.now() - t0C) / 1000.0 >= maxSceneSeconds) break;
    }

    const sceneRes = {};
    for (const sc of manifest.scenes) {
      if (sc.id === 'S5_FieldCoupled') {
        sceneRes[sc.id] = { unsupported: true, reason: 'No bidirectional shared-memory scalar field ABI' };
        continue;
      }
      const { mod, memRef } = await initStreamingManifold();
      const { Manifold, CrossSection } = mod;

      const evalOnce = () => {
        const dels = [];
        const keep = (x) => { dels.push(x); return x; };
        const t0 = performance.now();
        try {
          let result;
          if (sc.id === 'S1_PrimBoolean') {
            const p1 = keep(Manifold.cube([100, 60, 12], false).translate([-50, -30, 0]));
            const p2 = keep(Manifold.cylinder(10, 10, 10, 64, false).translate([-30, 0, 10]));
            const p3 = keep(Manifold.cylinder(10, 10, 10, 64, false).translate([30, 0, 10]));
            const p4 = keep(Manifold.cube([30, 6, 8], false).translate([-15, 15, 10]));
            const p5 = keep(Manifold.cube([30, 6, 8], false).translate([-15, -21, 10]));
            const p6 = keep(Manifold.sphere(8, 48).translate([0, 0, 12]));
            const p7 = keep(keep(CrossSection.circle(2.5, 48).translate([11.5, 0])).revolve(64).translate([0, 0, 12]));
            const h8 = keep(Manifold.cylinder(14, 4, 4, 48, false).translate([-40, -20, -1]));
            const h9 = keep(Manifold.cylinder(14, 4, 4, 48, false).translate([40, -20, -1]));
            const h10 = keep(Manifold.cylinder(14, 4, 4, 48, false).translate([40, 20, -1]));
            const h11 = keep(Manifold.cylinder(14, 4, 4, 48, false).translate([-40, 20, -1]));
            const h12 = keep(Manifold.cylinder(7, 5, 5, 48, false).translate([0, 0, -1]));
            result = keep(keep(Manifold.union([p1, p2, p3, p4, p5, p6, p7])).subtract(keep(Manifold.union([h8, h9, h10, h11, h12]))));
          } else if (sc.id === 'S2_ParamBracket') {
            const r = 3, pts = [];
            const arc = (cx, cy, a0, a1, n = 12) => {
              for (let k = 0; k <= n; k++) {
                const a = a0 + ((a1 - a0) * k) / n;
                pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
              }
            };
            arc(r, r, Math.PI, 1.5 * Math.PI);
            arc(12 - r, r, 1.5 * Math.PI, 2.0 * Math.PI);
            arc(12 + r, 38 - r, Math.PI, 0.5 * Math.PI);
            arc(80 - r, 38 + r, 1.5 * Math.PI, 2.0 * Math.PI);
            arc(80 - r, 50 - r, 0, 0.5 * Math.PI);
            arc(r, 50 - r, 0.5 * Math.PI, Math.PI);
            const body = keep(keep(new CrossSection([pts])).extrude(40));
            const hy1 = keep(Manifold.cylinder(16, 4, 4, 48, false).rotate([-90, 0, 0]).translate([36, 36, 20]));
            const hy2 = keep(Manifold.cylinder(16, 4, 4, 48, false).rotate([-90, 0, 0]).translate([62, 36, 20]));
            const hx1 = keep(Manifold.cylinder(16, 4, 4, 48, false).rotate([0, 90, 0]).translate([-2, 14, 12]));
            const hx2 = keep(Manifold.cylinder(16, 4, 4, 48, false).rotate([0, 90, 0]).translate([-2, 28, 28]));
            result = keep(body.subtract(keep(Manifold.union([hy1, hy2, hx1, hx2]))));
          } else if (sc.id === 'S3_HelicalCoil') {
            const coilR = 12, wireR = 1.2, pitch = 8, turns = 6, segU = 144, segV = 32;
            const vp = new Float32Array((segU + 1) * segV * 3);
            const tv = new Uint32Array(segU * segV * 6 + (segV - 2) * 6);
            const b = pitch / (2 * Math.PI);
            for (let i = 0; i <= segU; i++) {
              const th = (2 * Math.PI * turns * i) / segU;
              const sp = Math.hypot(coilR, b);
              const tx = (-coilR * Math.sin(th)) / sp, ty = (coilR * Math.cos(th)) / sp, tz = b / sp;
              const nx = -Math.cos(th), ny = -Math.sin(th);
              const bx = ty * 0 - tz * ny, by = tz * nx - tx * 0, bz = tx * ny - ty * nx;
              const cx = coilR * Math.cos(th), cy = coilR * Math.sin(th), cz = b * th;
              for (let j = 0; j < segV; j++) {
                const ph = (2 * Math.PI * j) / segV, cp = Math.cos(ph), sp2 = Math.sin(ph);
                const idx = (i * segV + j) * 3;
                vp[idx] = cx + wireR * (cp * nx + sp2 * bx);
                vp[idx + 1] = cy + wireR * (cp * ny + sp2 * by);
                vp[idx + 2] = cz + wireR * sp2 * bz;
              }
            }
            let k = 0;
            for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
              const jn = (j + 1) % segV, v00 = i * segV + j, v01 = i * segV + jn, v10 = (i + 1) * segV + j, v11 = (i + 1) * segV + jn;
              tv[k++] = v00; tv[k++] = v01; tv[k++] = v11; tv[k++] = v00; tv[k++] = v11; tv[k++] = v10;
            }
            for (let j = 1; j < segV - 1; j++) { tv[k++] = 0; tv[k++] = j + 1; tv[k++] = j; }
            for (let j = 1; j < segV - 1; j++) { tv[k++] = segU * segV; tv[k++] = segU * segV + j; tv[k++] = segU * segV + j + 1; }
            const msh = new mod.Mesh({ numProp: 3, vertProperties: vp, triVerts: tv });
            msh.merge();
            result = keep(new Manifold(msh));
          } else {
            const w = (2.0 * Math.PI) / 16.0, halfBand = 0.5 * w * 1.6;
            result = keep(Manifold.levelSet(([x, y, z]) => {
              const g = Math.cos(w * x) * Math.sin(w * y) + Math.cos(w * y) * Math.sin(w * z) + Math.cos(w * z) * Math.sin(w * x);
              return -Math.max(Math.sqrt(g * g + 1e-8) - halfBand, Math.hypot(x, y) - 16.0, Math.max(-z, z - 32.0));
            }, { min: [-17, -17, -1], max: [17, 17, 33] }, 0.53125, 0));
          }
          const mesh = result.getMesh();
          const dt = performance.now() - t0;
          const m = measureMesh(mesh.vertProperties, mesh.triVerts);
          return {
            dt,
            memMB: memRef ? memRef.buffer.byteLength / 1048576 : 0,
            volume: typeof result.volume === 'function' ? result.volume() : m.volume,
            surfaceArea: typeof result.surfaceArea === 'function' ? result.surfaceArea() : m.surfaceArea,
            vertexCount: m.vertexCount,
            triangleCount: m.triangleCount,
          };
        } finally {
          for (let i = dels.length - 1; i >= 0; i--) try { dels[i].delete(); } catch {}
        }
      };

      const first = evalOnce();
      for (let w = 0; w < warmup - 1; w++) evalOnce();
      const times = [];
      let peakMem = first.memMB, last = first;
      const tStart = performance.now();
      for (let i = 0; i < runs; i++) {
        const r = evalOnce();
        times.push(r.dt);
        if (r.memMB > peakMem) peakMem = r.memMB;
        last = r;
        if (i >= 4 && (performance.now() - tStart) / 1000.0 >= maxSceneSeconds) break;
      }
      sceneRes[sc.id] = {
        unsupported: false,
        latencyMs: summarizeSamples(times),
        peakMemoryMB: peakMem > 0 ? +peakMem.toFixed(2) : null,
        vertexCount: last.vertexCount,
        triangleCount: last.triangleCount,
        measuredVolumeMm3: +last.volume.toFixed(4),
        measuredAreaMm2: +last.surfaceArea.toFixed(4),
        volumeErrorPct: relErr(last.volume, sc.analytical.volume_mm3),
        areaErrorPct: relErr(last.surfaceArea, sc.analytical.surface_area_mm2),
      };
    }

    out.kernels.manifold = {
      coldStart: { initMs: summarizeSamples(coldTimes), initMemoryMB: coldMem > 0 ? +coldMem.toFixed(2) : null },
      scenes: sceneRes,
    };
  }

  // 3. OpenCASCADE.js cold-start instantiateStreaming time in Chromium (63 MB WASM compile+stream)
  {
    const coldTimes = [];
    const t0C = performance.now();
    for (let i = 0; i < Math.min(runs, 10); i++) {
      const ts = performance.now();
      await WebAssembly.compileStreaming(fetch(occWasmUrl, { cache: 'no-store' }));
      coldTimes.push(performance.now() - ts);
      if (i >= 2 && (performance.now() - t0C) / 1000.0 >= maxSceneSeconds) break;
    }
    out.kernels.opencascade = {
      coldStart: { initMs: summarizeSamples(coldTimes), note: 'WebAssembly.compileStreaming of opencascade.wasm.wasm' },
      scenes: {},
    };
  }

  return out;
}
