# OpenCAD Peer-Kernel Benchmark Suite

Reproducible comparison harness benchmarking **OpenCAD (Zig/WASM)** against **OpenCASCADE.js**, **Manifold (`manifold-3d`)**, and **OpenSCAD WASM (`openscad-wasm-prebuilt`)** across 5 standardized geometry workloads in both Node.js and headless Chromium.

## Scenes (`benchmarks/scenes/`)

| Scene | Description | Reference Volume ($\text{mm}^3$) |
| :--- | :--- | :--- |
| **`S1_PrimBoolean`** | CSG union/difference of 12 analytical primitives (3 boxes, 7 cylinders, 1 sphere, 1 torus) | `78,084.274` |
| **`S2_ParamBracket`** | Parametric L-bracket with Householder QR sketch constraints, 3 mm fillets, and 4 bolt holes | `53,918.230` |
| **`S3_HelicalCoil`** | Swept circular profile ($r = 1.2\text{ mm}$) along a 6-turn helical $SE(3)$ path ($R = 12\text{ mm}, p = 8\text{ mm}$) | `2,046.561` |
| **`S4_ImplicitTPMS`** | Gyroid TPMS ($\text{cell} = 16\text{ mm}, t = 1.6\text{ mm}$) clipped inside cylindrical shell ($R = 16\text{ mm}, H = 32\text{ mm}$) | `5,168.832` |
| **`S5_FieldCoupled`** | `S2` L-bracket modulated by a live `0x1F0000` scalar field via Field ABI v1 (`OCFD`, `f64`) | `65,222.593` |

## Metrics Recorded (Median & p95)

1. **Binary Footprint (KB):** Uncompressed & Brotli-compressed (`.wasm` + JS glue).
2. **Cold-Start Init Time (ms):** `WebAssembly.instantiate` / `WebAssembly.instantiateStreaming` through ready kernel handle.
3. **Geometry Evaluation Latency (ms):** Full scene AST/CSG/constraint/field evaluation to tessellated mesh buffers.
4. **Peak WASM Linear Memory (MB):** Maximum `WebAssembly.Memory` size during evaluation.
5. **Analytical Volume & Surface Area Error (%):** Relative deviation from closed-form formulas (or $160^3$ quadrature for `S4`).

## Usage

```bash
# Install isolated peer-kernel dependencies (excluded from root npm workspaces)
npm --prefix benchmarks install

# Run full 50-sample Node.js + headless Chromium benchmark & regenerate reports
npm --prefix benchmarks run bench:all

# Fast smoke run
node benchmarks/run-node.mjs --runs 5 --warmup 1
node benchmarks/run-browser.mjs --runs 5 --warmup 1
node benchmarks/render-report.mjs
```

Generated reports are written to `benchmarks/results/latest.{json,md}`, `docs/guide/benchmarks.md`, and injected into `README.md`.
