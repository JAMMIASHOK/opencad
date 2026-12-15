# Contributing to OpenCAD

Thank you for contributing to OpenCAD! This project adheres to strict concurrency protocols, exclusive directory write locks, and zero-memory-leak invariants.

---

## 1. Prerequisites

- **Zig 0.17+** (matching `.github/workflows/github-publish-all.yml`)
- **Node.js 20+** and **npm 10+**
- **CMake 3.20+** and **OpenCASCADE Technology (OCCT 7.6+)** (optional, for native oracle differential tests)

---

## 2. Getting Started

### Clone and Install
```bash
git clone https://github.com/hassaanmaqsood/opencad.git
cd opencad
npm install
```

### Build the Zig WebAssembly Modules
```bash
cd kernel-zig && zig build -Doptimize=ReleaseFast
# Produces stripped core WebAssembly modules in web-app/public/ and kernel-zig/zig-out/bin/:
# cad_kernel.wasm (~1.5 MB raw / ~377 KB Brotli) and cad_core.wasm
```

### Run Kernel Unit Tests & Anti-Cheat / Manifoldness Gates
```bash
npm run test:kernel
# Asserts 0 bytes leaked under std.testing.allocator across all 202 unit tests in 16 suites

./scripts/verify_gates.sh phase4
# Runs all 10 verification gates (Zero-Primitive Law, Blackbox ABI, CDML §14, SharedArrayBuffer Canary, STL/STEP & Euler-Poincaré manifoldness)
```

### Run Headless SDK Tests
```bash
npm run test:sdk
```

### Launch Interactive Web Application
```bash
npm run dev
# Starts Vite dev server at http://localhost:5173
```

### Run Playwright End-to-End Studio & Embed Verification
```bash
cd web-app && npx playwright test tests/studio_and_embed.spec.ts
# Executes all 10 automated Playwright browser checks for Studio, Capture Modal, Section Inspector & Embed Viewer
```

---

## 3. Architecture & Coding Invariants

1. **Memory Safety:** Every dynamic allocation in the Zig kernel must be paired with its deallocation under `std.testing.allocator`. Zero byte leaks are permitted.
2. **C ABI Stability:** The signatures in `abi/cad_kernel.h` are frozen. Custom operations must be registered via `CadPluginOpVTable`.
3. **WASM Binary Footprint:** `cad_kernel.wasm` must remain under `2.0 MiB` uncompressed (`~377 KB` Brotli compressed).
4. **Interactive Performance:** The Three.js viewport must maintain steady 60 FPS rendering throughput during camera orbits and timeline scrubbing.
