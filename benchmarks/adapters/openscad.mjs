import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { measureFilesFootprint, measureStlBuffer } from '../lib/stats.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scadDir = path.resolve(__dirname, '..', 'node_modules', 'openscad-wasm-prebuilt');
const pkgJson = JSON.parse(fs.readFileSync(path.join(scadDir, 'package.json'), 'utf8'));
const scadJsPath = path.join(scadDir, 'dist', 'openscad.js');

const SCAD_SCENES = {
  S1_PrimBoolean: `
$fn = 48;
difference() {
  union() {
    translate([-50, -30, 0]) cube([100, 60, 12]);
    translate([-30, 0, 10]) cylinder(r=10, h=10);
    translate([30, 0, 10])  cylinder(r=10, h=10);
    translate([-15, 15, 10]) cube([30, 6, 8]);
    translate([-15, -21, 10]) cube([30, 6, 8]);
    translate([0, 0, 12]) sphere(r=8);
    translate([0, 0, 12]) rotate_extrude() translate([11.5, 0, 0]) circle(r=2.5);
  }
  translate([-40, -20, -1]) cylinder(r=4, h=14);
  translate([40, -20, -1])  cylinder(r=4, h=14);
  translate([40, 20, -1])   cylinder(r=4, h=14);
  translate([-40, 20, -1])  cylinder(r=4, h=14);
  translate([0, 0, -1])     cylinder(r=5, h=7);
}
`,
  S2_ParamBracket: `
$fn = 40;
difference() {
  linear_extrude(height=40)
    offset(r=3) offset(delta=-6) offset(r=3)
      polygon([[0,0],[12,0],[12,38],[80,38],[80,50],[0,50]]);
  translate([36, 36, 20]) rotate([-90, 0, 0]) cylinder(r=4, h=16);
  translate([62, 36, 20]) rotate([-90, 0, 0]) cylinder(r=4, h=16);
  translate([-2, 14, 12]) rotate([0, 90, 0])  cylinder(r=4, h=16);
  translate([-2, 28, 28]) rotate([0, 90, 0])  cylinder(r=4, h=16);
}
`,
  S3_HelicalCoil: `
// Exact helical tube polyhedron (r=1.2, R=12, pitch=8, 6 turns)
function helix_pt(i, j, R, r, p, N, nu, nv) =
  let(
    th = 360 * N * i / nu,
    b = p / (2 * PI),
    sp = sqrt(R*R + b*b),
    cx = R * cos(th), cy = R * sin(th), cz = b * (th * PI / 180),
    tx = (-R * sin(th)) / sp, ty = (R * cos(th)) / sp, tz = b / sp,
    nx = -cos(th), ny = -sin(th), nz = 0,
    bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx,
    ph = 360 * j / nv, cph = cos(ph), sph = sin(ph)
  ) [cx + r*(cph*nx + sph*bx), cy + r*(cph*ny + sph*by), cz + r*(cph*nz + sph*bz)];

nu = 120; nv = 24;
pts = [for (i = [0:nu], j = [0:nv-1]) helix_pt(i, j, 12, 1.2, 8, 6, nu, nv)];
side_faces = [
  for (i = [0:nu-1], j = [0:nv-1])
    let(jn = (j + 1) % nv, a = i*nv+j, b = i*nv+jn, c = (i+1)*nv+jn, d = (i+1)*nv+j)
    each [[a, b, c], [a, c, d]]
];
cap0 = [for (j = [1:nv-2]) [0, j+1, j]];
cap1 = [for (j = [1:nv-2]) [nu*nv, nu*nv+j, nu*nv+j+1]];
polyhedron(points=pts, faces=concat(side_faces, cap0, cap1));
`,
};

let cachedModule = null;
async function getMod() {
  if (!cachedModule) {
    cachedModule = await import(scadJsPath);
  }
  return cachedModule;
}

export const openscadAdapter = {
  id: 'openscad',
  name: 'OpenSCAD WASM',
  version: pkgJson.version,
  browserSupported: false, // openscad-wasm-prebuilt bundles Node/CJS WASM payload as single 11 MB module

  measureFootprint() {
    // openscad-wasm-prebuilt embeds its WASM payload inside openscad.js (~11 MB total).
    // Extract embedded base64 WASM size accurately when available for the raw WASM breakdown.
    const jsStat = measureFilesFootprint([scadJsPath]);
    return {
      wasm: jsStat,
      total: jsStat,
      note: 'openscad-wasm-prebuilt bundles WASM inside openscad.js',
    };
  },

  async coldStartInit() {
    const { createOpenSCAD } = await getMod();
    const t0 = performance.now();
    const scad = await createOpenSCAD({ print: () => {}, printErr: () => {} });
    const inst = scad.getInstance();
    const dt = performance.now() - t0;
    return {
      elapsedMs: dt,
      memoryMB: inst.HEAPU8 ? inst.HEAPU8.byteLength / 1048576 : null,
    };
  },

  async createInstance() {
    return { createOpenSCAD: (await getMod()).createOpenSCAD };
  },

  async evaluateScene(ctx, sceneId) {
    const code = SCAD_SCENES[sceneId];
    if (!code) {
      return {
        unsupported: true,
        reason: sceneId === 'S4_ImplicitTPMS' ? 'No native implicit SDF / Gyroid levelSet operator' : 'No shared-memory scalar field ABI',
      };
    }

    // Emscripten callMain() tears down C++ static state per invocation; isolate fresh OpenSCAD runtime per eval.
    const t0 = performance.now();
    const scad = await ctx.createOpenSCAD({ print: () => {}, printErr: () => {} });
    const inst = scad.getInstance();
    inst.FS.writeFile('/in.scad', code);
    inst.callMain(['/in.scad', '--backend=Manifold', '-o', '/out.stl']);
    const stlBytes = inst.FS.readFile('/out.stl');
    const dt = performance.now() - t0;

    const metrics = measureStlBuffer(stlBytes);
    return {
      elapsedMs: dt,
      peakMemoryMB: inst.HEAPU8 ? inst.HEAPU8.byteLength / 1048576 : null,
      vertexCount: metrics.vertexCount,
      triangleCount: metrics.triangleCount,
      volume: metrics.volume,
      surfaceArea: metrics.surfaceArea,
    };
  },

  disposeInstance(_ctx) {},
};
