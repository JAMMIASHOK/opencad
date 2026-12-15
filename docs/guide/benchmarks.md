---
title: Peer-Kernel Benchmarks
---

# OpenCAD Peer-Kernel Benchmark Report

> Reproducible benchmark snapshot at commit `12262e4` (2026-12-15) on **Intel(R) Core(TM) i5-5300U CPU @ 2.30GHz** (4 logical cores, 7.6 GB RAM, Node v22.18.0, Chromium 156.0.8078.4).

## 1. Binary Footprint & Cold-Start Initialization

| Engine | WASM Raw / Brotli (KB) | Total Bundle Raw / Brotli (KB) | Node Cold-Start Med / p95 (ms) | Chromium Streaming Cold-Start Med / p95 (ms) |
| :--- | :---: | :---: | :---: | :---: |
| **OpenCAD (Zig/WASM)** `v0.1.0` | 1522.0 / 377.0 | 1596.5 / 390.2 | 16.13 / 29.91 | 16.90 / 53.76 |
| **Manifold (C++/WASM)** `v4.0.0` | 587.8 / 193.9 | 673.3 / 213.1 | 9.43 / 18.16 | 10.19 / 16.92 |
| **OpenCASCADE.js (OCCT/WASM)** `v1.1.1` | 64320.3 / 11011.0 | 64643.4 / 11059.8 | 1863.7 / 35794.3 (n=6) | 304.2 / 446.1 (n=10) |
| **OpenSCAD WASM** `v1.2.0` | 10812.0 / 2988.9 | 10812.0 / 2988.9 | 202.8 / 1966.8 | N/A (Node only) |

## 2. Geometry Evaluation Latency, Peak Linear Memory & Accuracy (Node.js)

Target sample count: **50 runs** (3 warmup) per cell; cells exceeding 30s wall budget report exact `(n=...)`.

| Scene | Engine | Eval Latency Med / p95 (ms) | Peak WASM Memory (MB) | Volume / Area Error (%) |
| :--- | :--- | :---: | :---: | :---: |
| **S1_PrimBoolean** | OpenCAD (Zig/WASM) | 3158.4 / 4225.9 (n=10) | 65.13 | 0.042% / 0.003% |
| **S1_PrimBoolean** | Manifold (C++/WASM) | 85.92 / 104.0 | 99.69 | 0.018% / 0.012% |
| **S1_PrimBoolean** | OpenCASCADE.js (OCCT/WASM) | 1953.4 / 2146.0 (n=16) | 64.00 | 0.000% / 0.000% |
| **S1_PrimBoolean** | OpenSCAD WASM | 689.9 / 1343.8 (n=27) | 16.00 | 0.023% / 0.005% |
| **S2_ParamBracket** | OpenCAD (Zig/WASM) | 338.5 / 509.6 | 16.56 | 0.195% / 0.255% |
| **S2_ParamBracket** | Manifold (C++/WASM) | 15.45 / 17.58 | 16.00 | 0.007% / 0.005% |
| **S2_ParamBracket** | OpenCASCADE.js (OCCT/WASM) | 984.9 / 1061.8 (n=31) | 64.00 | 0.000% / 0.000% |
| **S2_ParamBracket** | OpenSCAD WASM | 217.5 / 2702.7 (n=32) | 16.00 | 0.136% / 0.341% |
| **S3_HelicalCoil** | OpenCAD (Zig/WASM) | 18.53 / 26.13 | 11.94 | 1.728% / 1.142% |
| **S3_HelicalCoil** | Manifold (C++/WASM) | 16.94 / 17.66 | 16.00 | 1.311% / 0.862% |
| **S3_HelicalCoil** | OpenCASCADE.js (OCCT/WASM) | 16593.7 / 16726.2 (n=2) | 132.75 | 0.564% / 0.000% |
| **S3_HelicalCoil** | OpenSCAD WASM | 1979.3 / 4130.2 (n=11) | 16.00 | 2.354% / 1.293% |
| **S4_ImplicitTPMS** | OpenCAD (Zig/WASM) | 189.9 / 492.6 | 20.75 | 2.276% / 6.702% |
| **S4_ImplicitTPMS** | Manifold (C++/WASM) | 950.2 / 1058.7 (n=31) | 123.94 | 0.676% / 2.593% |
| **S4_ImplicitTPMS** | OpenCASCADE.js (OCCT/WASM) | N/A (No native implicit SDF / Gyroid levelSet operator) | — | — |
| **S4_ImplicitTPMS** | OpenSCAD WASM | N/A (No native implicit SDF / Gyroid levelSet operator) | — | — |
| **S5_FieldCoupled** | OpenCAD (Zig/WASM) | 452.7 / 504.1 | 29.13 | 1.785% / 4.238% |
| **S5_FieldCoupled** | Manifold (C++/WASM) | N/A (No bidirectional shared-memory scalar field ABI) | — | — |
| **S5_FieldCoupled** | OpenCASCADE.js (OCCT/WASM) | N/A (No bidirectional shared-memory scalar field ABI) | — | — |
| **S5_FieldCoupled** | OpenSCAD WASM | N/A (No shared-memory scalar field ABI) | — | — |

## 3. Chromium Headless Evaluation (SharedArrayBuffer + `instantiateStreaming`)

| Scene | Engine | Eval Latency Med / p95 (ms) | Peak WASM Memory (MB) | Volume / Area Error (%) |
| :--- | :--- | :---: | :---: | :---: |
| **S1_PrimBoolean** | OpenCAD (Zig/WASM) | 1017.4 / 1034.2 (n=30) | 65.13 | 0.042% / 0.003% |
| **S1_PrimBoolean** | Manifold (C++/WASM) | 51.66 / 54.23 | 99.69 | 0.018% / 0.012% |
| **S2_ParamBracket** | OpenCAD (Zig/WASM) | 154.6 / 157.8 | 16.56 | 0.195% / 0.255% |
| **S2_ParamBracket** | Manifold (C++/WASM) | 8.24 / 9.73 | 16.00 | 0.007% / 0.005% |
| **S3_HelicalCoil** | OpenCAD (Zig/WASM) | 11.44 / 13.45 | 11.94 | 1.728% / 1.142% |
| **S3_HelicalCoil** | Manifold (C++/WASM) | 10.76 / 12.24 | 16.00 | 1.311% / 0.862% |
| **S4_ImplicitTPMS** | OpenCAD (Zig/WASM) | 99.63 / 102.8 | 20.75 | 2.276% / 6.702% |
| **S4_ImplicitTPMS** | Manifold (C++/WASM) | 745.3 / 775.1 (n=40) | 123.94 | 0.676% / 2.593% |
| **S5_FieldCoupled** | OpenCAD (Zig/WASM) | 301.2 / 304.9 | 29.13 | 1.785% / 4.238% |
| **S5_FieldCoupled** | Manifold (C++/WASM) | N/A | — | — |

## 4. Analytical Reference Values & Methodology

- **S1–S3 Reference Volumes/Areas:** Exact closed-form analytical equations (`S1 = 78084.274 mm³`, `S2 = 53918.23 mm³`, `S3 = 2046.561 mm³`).
- **S4_ImplicitTPMS & S5_FieldCoupled:** `S4 = 5168.832 mm³` ($160^3$ coarea quadrature); `S5 = 65222.593 mm³` piecewise integral over `0x1F0000` `Float64Array` `OCFD` field.
- **Unsupported Peer Cells:** `OpenCASCADE.js` and `OpenSCAD WASM` mark `S4_ImplicitTPMS` and `S5_FieldCoupled` as `N/A` because neither provides native implicit SDF Dual Contouring or a zero-copy shared-memory scalar field ABI; `Manifold` marks `S5_FieldCoupled` as `N/A` for lack of a shared-memory scalar field ABI.
- **Footprint Note:** `openscad-wasm-prebuilt` embeds its compiled WASM binary inside `dist/openscad.js`.
