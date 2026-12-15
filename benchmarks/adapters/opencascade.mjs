import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { measureFilesFootprint } from '../lib/stats.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const occDir = path.resolve(__dirname, '..', 'node_modules', 'opencascade.js');
const pkgJson = JSON.parse(fs.readFileSync(path.join(occDir, 'package.json'), 'utf8'));
const wasmPath = path.join(occDir, 'dist', 'opencascade.wasm.wasm');
const jsPath = path.join(occDir, 'dist', 'opencascade.wasm.js');

// opencascade.wasm.js is compiled with Emscripten Node CJS globals (__dirname, require) inside an ESM package
if (typeof globalThis.__dirname === 'undefined') {
  globalThis.__dirname = path.dirname(jsPath);
}
if (typeof globalThis.require === 'undefined') {
  globalThis.require = createRequire(import.meta.url);
}

let cachedOccFactory = null;
let cachedWasmBinary = null;

async function loadFactoryAndBytes() {
  if (!cachedOccFactory) {
    cachedOccFactory = (await import(jsPath)).default;
  }
  if (!cachedWasmBinary) {
    cachedWasmBinary = fs.readFileSync(wasmPath);
  }
  return { ocMod: cachedOccFactory, wasmBinary: cachedWasmBinary };
}

function makeTrackedHelpers(oc) {
  const handles = [];
  const keep = (obj) => {
    handles.push(obj);
    return obj;
  };
  const cleanup = () => {
    for (let i = handles.length - 1; i >= 0; i--) {
      try {
        if (handles[i] && typeof handles[i].delete === 'function') handles[i].delete();
      } catch {}
    }
    handles.length = 0;
  };

  const pnt = (x, y, z) => keep(new oc.gp_Pnt_3(x, y, z));
  const dir = (x, y, z) => keep(new oc.gp_Dir_4(x, y, z));
  const vec = (x, y, z) => keep(new oc.gp_Vec_4(x, y, z));
  const ax2 = (x, y, z, dx, dy, dz) => keep(new oc.gp_Ax2_3(pnt(x, y, z), dir(dx, dy, dz)));

  const box = (x, y, z, dx, dy, dz) => {
    const b = keep(new oc.BRepPrimAPI_MakeBox_3(pnt(x, y, z), pnt(x + dx, y + dy, z + dz)));
    return keep(b.Shape());
  };
  const cyl = (x, y, z, dx, dy, dz, R, H) => {
    const c = keep(new oc.BRepPrimAPI_MakeCylinder_3(ax2(x, y, z, dx, dy, dz), R, H));
    return keep(c.Shape());
  };
  const sph = (x, y, z, R) => {
    const s = keep(new oc.BRepPrimAPI_MakeSphere_5(pnt(x, y, z), R));
    return keep(s.Shape());
  };
  const tor = (x, y, z, R, r) => {
    const t = keep(new oc.BRepPrimAPI_MakeTorus_5(ax2(x, y, z, 0, 0, 1), R, r));
    return keep(t.Shape());
  };
  const fuse = (a, b) => {
    const op = keep(new oc.BRepAlgoAPI_Fuse_3(a, b));
    return keep(op.Shape());
  };
  const cut = (a, b) => {
    const op = keep(new oc.BRepAlgoAPI_Cut_3(a, b));
    return keep(op.Shape());
  };

  return { keep, cleanup, pnt, dir, vec, ax2, box, cyl, sph, tor, fuse, cut };
}

function measureOcctShape(oc, shape, keep) {
  const gp = keep(new oc.GProp_GProps_1());
  oc.BRepGProp.VolumeProperties_1(shape, gp, true, false, false);
  const volume = gp.Mass();
  oc.BRepGProp.SurfaceProperties_1(shape, gp, true, false);
  const surfaceArea = gp.Mass();

  keep(new oc.BRepMesh_IncrementalMesh_2(shape, 0.05, false, 0.1, false));
  const fexp = keep(new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
  const loc = keep(new oc.TopLoc_Location_1());
  let triangleCount = 0;
  let vertexCount = 0;
  while (fexp.More()) {
    const face = oc.TopoDS.Face_1(fexp.Current());
    const tri = oc.BRep_Tool.Triangulation(face, loc);
    if (!tri.IsNull()) {
      const tObj = tri.get();
      triangleCount += tObj.NbTriangles();
      vertexCount += tObj.NbNodes();
    }
    tri.delete();
    face.delete();
    fexp.Next();
  }
  return { volume, surfaceArea, vertexCount, triangleCount };
}

export const opencascadeAdapter = {
  id: 'opencascade',
  name: 'OpenCASCADE.js (OCCT/WASM)',
  version: pkgJson.version,
  browserSupported: false, // 65 MB synchronous binary handled in Node benchmark suite

  measureFootprint() {
    return {
      wasm: measureFilesFootprint([wasmPath]),
      total: measureFilesFootprint([wasmPath, jsPath]),
    };
  },

  async coldStartInit() {
    const { ocMod, wasmBinary } = await loadFactoryAndBytes();
    const t0 = performance.now();
    const oc = await new ocMod({ wasmBinary });
    const dt = performance.now() - t0;
    return {
      elapsedMs: dt,
      memoryMB: oc.HEAPU8 ? oc.HEAPU8.byteLength / 1048576 : null,
    };
  },

  async createInstance() {
    const { ocMod, wasmBinary } = await loadFactoryAndBytes();
    const oc = await new ocMod({ wasmBinary });
    return { oc };
  },

  async evaluateScene(ctx, sceneId) {
    const { oc } = ctx;
    if (sceneId === 'S4_ImplicitTPMS' || sceneId === 'S5_FieldCoupled') {
      return {
        unsupported: true,
        reason: sceneId === 'S4_ImplicitTPMS'
          ? 'No native implicit SDF / Gyroid levelSet operator'
          : 'No bidirectional shared-memory scalar field ABI',
      };
    }

    const h = makeTrackedHelpers(oc);
    const t0 = performance.now();
    try {
      let shape;
      if (sceneId === 'S1_PrimBoolean') {
        let cur = h.box(-50, -30, 0, 100, 60, 12);
        cur = h.fuse(cur, h.cyl(-30, 0, 10, 0, 0, 1, 10, 10));
        cur = h.fuse(cur, h.cyl(30, 0, 10, 0, 0, 1, 10, 10));
        cur = h.fuse(cur, h.box(-15, 15, 10, 30, 6, 8));
        cur = h.fuse(cur, h.box(-15, -21, 10, 30, 6, 8));
        cur = h.fuse(cur, h.sph(0, 0, 12, 8));
        cur = h.fuse(cur, h.tor(0, 0, 12, 11.5, 2.5));
        cur = h.cut(cur, h.cyl(-40, -20, -1, 0, 0, 1, 4, 14));
        cur = h.cut(cur, h.cyl(40, -20, -1, 0, 0, 1, 4, 14));
        cur = h.cut(cur, h.cyl(40, 20, -1, 0, 0, 1, 4, 14));
        cur = h.cut(cur, h.cyl(-40, 20, -1, 0, 0, 1, 4, 14));
        shape = h.cut(cur, h.cyl(0, 0, -1, 0, 0, 1, 5, 7));
      } else if (sceneId === 'S2_ParamBracket') {
        const poly = h.keep(new oc.BRepBuilderAPI_MakePolygon_1());
        for (const [x, y] of [[0, 0], [12, 0], [12, 38], [80, 38], [80, 50], [0, 50]]) {
          poly.Add_1(h.pnt(x, y, 0));
        }
        poly.Close();
        const face = h.keep(new oc.BRepBuilderAPI_MakeFace_15(h.keep(poly.Wire()), true).Shape());
        const prism = h.keep(new oc.BRepPrimAPI_MakePrism_1(face, h.vec(0, 0, 40), false, true).Shape());
        const fil = h.keep(new oc.BRepFilletAPI_MakeFillet(prism, oc.ChFi3d_FilletShape.ChFi3d_Rational));
        const exp = h.keep(new oc.TopExp_Explorer_2(prism, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
        while (exp.More()) {
          const edge = oc.TopoDS.Edge_1(exp.Current());
          const c3 = new oc.BRepAdaptor_Curve_2(edge);
          const pa = c3.Value(c3.FirstParameter());
          const pb = c3.Value(c3.LastParameter());
          if (Math.abs(pb.Z() - pa.Z()) > 39.0) fil.Add_2(3.0, edge);
          pa.delete(); pb.delete(); c3.delete(); edge.delete();
          exp.Next();
        }
        let cur = h.keep(fil.Shape());
        cur = h.cut(cur, h.cyl(36, 36, 20, 0, 1, 0, 4, 16));
        cur = h.cut(cur, h.cyl(62, 36, 20, 0, 1, 0, 4, 16));
        cur = h.cut(cur, h.cyl(-2, 14, 12, 1, 0, 0, 4, 16));
        shape = h.cut(cur, h.cyl(-2, 28, 28, 1, 0, 0, 4, 16));
      } else if (sceneId === 'S3_HelicalCoil') {
        const turns = 6.0;
        const pitch = 8.0;
        const coilR = 12.0;
        const wireR = 1.2;
        const nPts = 73;
        const pts = h.keep(new oc.TColgp_Array1OfPnt_2(1, nPts));
        for (let i = 1; i <= nPts; i++) {
          const th = (2 * Math.PI * turns * (i - 1)) / (nPts - 1);
          pts.SetValue(i, h.pnt(coilR * Math.cos(th), coilR * Math.sin(th), (pitch * turns * (i - 1)) / (nPts - 1)));
        }
        const bsH = h.keep(new oc.GeomAPI_PointsToBSpline_2(pts, 3, 8, oc.GeomAbs_Shape.GeomAbs_C2, 1e-4).Curve());
        const baseC = h.keep(new oc.Handle_Geom_Curve_2(bsH.get()));
        const spineEdge = h.keep(new oc.BRepBuilderAPI_MakeEdge_24(baseC).Edge());
        const spineWire = h.keep(new oc.BRepBuilderAPI_MakeWire_2(spineEdge).Wire());
        const b = pitch / (2 * Math.PI);
        const circ = h.keep(new oc.gp_Circ_2(h.ax2(coilR, 0, 0, 0, coilR, b), wireR));
        const profEdge = h.keep(new oc.BRepBuilderAPI_MakeEdge_8(circ).Edge());
        const profWire = h.keep(new oc.BRepBuilderAPI_MakeWire_2(profEdge).Wire());
        const profFace = h.keep(new oc.BRepBuilderAPI_MakeFace_15(profWire, true).Shape());
        const pipe = h.keep(new oc.BRepOffsetAPI_MakePipe_1(spineWire, profFace));
        shape = h.keep(pipe.Shape());
      } else {
        throw new Error(`Unknown scene ${sceneId}`);
      }

      const metrics = measureOcctShape(oc, shape, h.keep);
      const dt = performance.now() - t0;

      return {
        elapsedMs: dt,
        peakMemoryMB: oc.HEAPU8 ? oc.HEAPU8.byteLength / 1048576 : null,
        vertexCount: metrics.vertexCount,
        triangleCount: metrics.triangleCount,
        volume: metrics.volume,
        surfaceArea: metrics.surfaceArea,
      };
    } finally {
      h.cleanup();
    }
  },

  disposeInstance(_ctx) {},
};
