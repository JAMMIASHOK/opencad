# OpenCAD

> Parametric 3D CAD kernel, CDML v1.0 compiler, and web viewer.
> The kernel compiles from Zig to freestanding WebAssembly. The browser interface uses TypeScript and Three.js.

[![Live Studio](https://img.shields.io/badge/Live_Studio-hassaanmaqsood.github.io%2Fopencad%2Fstudio-0C71E4?style=for-the-badge&logo=googlechrome)](https://hassaanmaqsood.github.io/opencad/studio/)
[![Interactive Showcase](https://img.shields.io/badge/Interactive_Showcase-Live_Embeds-0A50A8?style=for-the-badge)](https://hassaanmaqsood.github.io/opencad/guide/showcase)
[![FEAScript Loop Demo](https://img.shields.io/badge/FEAScript_FEM_Loop-Live_Demo-18181B?style=for-the-badge)](https://hassaanmaqsood.github.io/opencad/feascript-demo.html)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-green.svg)](https://opensource.org/licenses/Apache-2.0)
[![Zig Tests](https://img.shields.io/badge/Zig_Unit_Tests-203%2F203_Passed-brightgreen.svg)](./kernel-zig)
[![Verification Gates](https://img.shields.io/badge/Verification_Gates-All_10_Passed-success.svg)](./scripts/verify_gates.sh)

<p align="center">
  <img src="./docs/public/assets/opencad-showcase.gif" alt="OpenCAD Showcase: Z-Up B-Rep, TPMS Metamaterials, Helical Threads, Dynamic Section Views, Headless 4-Layer HLR, and ESP32-C3 128x64 OLED CAD" width="760" />
</p>

<p align="center">
  <a href="https://hassaanmaqsood.github.io/opencad/studio/"><strong>Launch Live 3D Studio ↗</strong></a> ·
  <a href="https://hassaanmaqsood.github.io/opencad/guide/showcase">Interactive Guide Showcase</a> ·
  <a href="./docs/guide/benchmarks.md">Peer Benchmarks</a> ·
  <a href="./examples/esp32c3-oled-cad/">$2 ESP32-C3 OLED Example</a>
</p>

---

<!-- BENCHMARKS:START -->
### Reproducible Peer-Kernel Benchmarks (`12262e4`)

> Full methodology, Chromium streaming numbers, and per-scene error breakdown: [Benchmarks Guide](./docs/guide/benchmarks.md) · Harness: [`benchmarks/`](./benchmarks/README.md)

| Engine | Footprint WASM Raw / Brotli (KB) | Node Cold-Start (ms) | S1 PrimBoolean (ms / MB) | S2 ParamBracket (ms / MB) | S3 HelicalCoil (ms / MB) | S4 ImplicitTPMS (ms) | S5 FieldCoupled (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **OpenCAD (Zig/WASM)** | 1522 / 377 | 16.13 / 29.91 | 3158.4 / 4225.9 (n=10) (65.13 MB) | 338.5 / 509.6 (16.56 MB) | 18.53 / 26.13 (11.94 MB) | 189.9 / 492.6 | 452.7 / 504.1 |
| **Manifold (C++/WASM)** | 588 / 194 | 9.43 / 18.16 | 85.92 / 104.0 (99.69 MB) | 15.45 / 17.58 (16 MB) | 16.94 / 17.66 (16 MB) | 950.2 / 1058.7 (n=31) | N/A |
| **OpenCASCADE.js (OCCT/WASM)** | 64320 / 11011 | 1863.7 / 35794.3 (n=6) | 1953.4 / 2146.0 (n=16) (64 MB) | 984.9 / 1061.8 (n=31) (64 MB) | 16593.7 / 16726.2 (n=2) (132.75 MB) | N/A | N/A |
| **OpenSCAD WASM** | 10812 / 2989 | 202.8 / 1966.8 | 689.9 / 1343.8 (n=27) (16 MB) | 217.5 / 2702.7 (n=32) (16 MB) | 1979.3 / 4130.2 (n=11) (16 MB) | N/A | N/A |

*Chromium `WebAssembly.instantiateStreaming` cold-start (OpenCAD): **16.90 ms** median / **53.76 ms** p95 (n=50).*
<!-- BENCHMARKS:END -->

---

## System Architecture

OpenCAD generates solids from mathematical equations and sweeps. The engine contains no hardcoded box or cylinder meshes. The system consists of four parts:

1. **Kernel (`cad_kernel.wasm`):**
   A freestanding WebAssembly module conforming to [`abi/cad_kernel.h`](./abi/cad_kernel.h). It exposes C-ABI operators for forward-mode automatic differentiation, Householder QR constraint solving, NURBS and `SE(3)` sweeps, Manifold Dual Contouring, pure-Zig `a3drlib` CPU rasterization (`PNG`/`PPM`/`BMP`), 4-layer HLR vector export (`SVG`/`DXF`), dynamic `<section-view>` plane slicing with ANSI31 hatching, and analytical AP214 STEP / STL export.

2. **CDML v1.0 (Computational Design Markup Language):**
   A declarative XML format that defines parametric variables, 2D sketches, 3D sweeps, dynamic section views, physical probes, and file exports (with concise `CDML-C` and fluent TypeScript/Python builders).

3. **Shared Memory (`SharedArrayBuffer`):**
   A single linear memory buffer (`0x000000..0x5F0000` fixed regions plus dynamic heap above `0x600000`). The 128-byte header stays pinned at `0x0F0000`. Meshes up to 1 MiB stay inline at `0x0F0080`, while larger meshes spill onto the heap above `0x600000` without copying data to WebGL.

4. **Web Studio and Embed Viewer:**
   A browser application with a split code editor and a Three.js 3D viewport. The viewer embeds into web pages through a custom HTML element.

---

## Installation and Distribution

OpenCAD does not publish packages to public npm or PyPI registries. You obtain releases from GitHub Actions and GitHub Releases.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          OpenCAD Distribution Files                         │
├─────────────────────┬─────────────────────┬─────────────────────────────────┤
│ GitHub Releases     │ GitHub dist Branch  │ GitHub Actions Artifacts        │
│ Standalone bundles  │ CDN & Git installs  │ Automated build outputs         │
└─────────────────────┴─────────────────────┴─────────────────────────────────┘
```

### 1. Download Release Artifacts (GitHub Releases)

Download precompiled archives from the [OpenCAD Releases](https://github.com/hassaanmaqsood/opencad/releases) page:

| File | Format | Description |
| :--- | :--- | :--- |
| `opencad-wasm-sdk.zip` | ZIP archive | Contains TypeScript declarations, JavaScript modules, C headers, and WASM binaries. |
| `opencad-portable.html` | HTML file | A single offline CAD studio. Runs in any modern web browser without an internet connection. |
| `cad_kernel.wasm` | WebAssembly | The freestanding mathematical kernel conforming to `abi/cad_kernel.h`. |
| `feascript-demo.html` | HTML demo | Closed-loop parametric CAD and FEAScript 2D thermal FEM demo ([live page](https://hassaanmaqsood.github.io/opencad/feascript-demo.html), [guide](./examples/feascript-loop/README.md)). |
| `opencad.mjs` | ES module | Standalone JavaScript module for browser and Node.js environments. |
| `opencad-element.mjs` | ES module | Web Component defining the `<opencad-viewer>` custom element. |
| `opencad-examples.zip` | ZIP archive | A curated suite of 22 parametric CDML v1.0 models across 6 engineering domains. |

### 2. JavaScript and TypeScript Usage

#### Option A: Import from CDN (Recommended for Browsers)
Import the ES module directly from the GitHub distribution branch:

```html
<script type="module">
  import { OpenCadKernel } from 'https://cdn.jsdelivr.net/gh/hassaanmaqsood/opencad@dist/opencad.mjs';

  const kernel = await OpenCadKernel.create();
  const result = kernel.evaluateCdml(xmlString);

  if (result.status === 0) {
    const mesh = kernel.getTessellationMesh();
    console.log(`Vertices: ${mesh.vertexCount}, Triangles: ${mesh.triangleCount}`);
    const stepText = kernel.exportStep();
    const stlData = kernel.exportStl({ binary: true });
  }
</script>
```

#### Option B: Install from GitHub via npm
Add the distribution branch directly to your `package.json`:

```bash
npm install github:hassaanmaqsood/opencad#dist
```

Import OpenCAD in your project:

```typescript
import { OpenCadKernel } from '@open-cad/core-sdk';

const kernel = await OpenCadKernel.create();
const result = kernel.evaluateCdml(xmlString);
```

#### Option C: Unpack the Release SDK Archive
Download `opencad-wasm-sdk.zip` from the latest release. Extract the archive into your project directory.

### 3. Embed 3D Models (Iframe and Web Component)

#### Option A: Embed with an HTML Iframe
Embed the live studio in any web page or documentation site with an `<iframe>` tag:

```html
<iframe
  src="https://hassaanmaqsood.github.io/opencad/studio/?embed=true&src=/opencad/examples/aerospace/tpms_rib_bracket.cdml&code=false&params=false"
  width="100%"
  height="500"
  style="border: 0; border-radius: 8px;"
  loading="lazy"
  title="OpenCAD 3D Model">
</iframe>
```

Use these URL query parameters to control the embedded view:

| Parameter | Values | Effect |
| :--- | :--- | :--- |
| `embed` | `true` / `false` | Hides the code editor pane and renders a full-bleed 3D viewport. |
| `src` or `cdml` | URL or XML string | Loads a CDML model file from an HTTPS URL, relative path, or inline XML string. |
| `code` or `code-toggle` | `true` / `false` | Hides or shows the Code toggle button and the editor pane. |
| `params` or `gui` | `true` / `false` | Hides or shows the Parameters panel and its toggle button. |
| `params-toggle` | `true` / `false` | Hides or shows the Parameters toggle button in the dock. |
| `vars` | Comma-separated IDs | Filters which variables appear in the Parameters panel. |
| `probes` | Comma-separated IDs | Filters which physical probes appear in the Parameters panel. |
| `exports` | `step`, `stl` | Filters which export buttons appear in the Parameters panel. |

Add `gui=true` and `params-toggle=false` when you want fixed parameter sliders without a hide button:

```html
<iframe
  src="https://hassaanmaqsood.github.io/opencad/studio/?embed=true&src=/opencad/examples/aerospace/tpms_rib_bracket.cdml&gui=true&code-toggle=false&params-toggle=false&vars=flange_w,bore_r&exports=stl"
  width="100%"
  height="500"
  style="border: 0;"
  title="OpenCAD Parametric Flange">
</iframe>
```

#### Option B: Embed with the Web Component
Load the custom element from the CDN:

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/hassaanmaqsood/opencad@dist/opencad-element.mjs"></script>

<!-- Embedded 3D viewer -->
<opencad-viewer
  src="https://raw.githubusercontent.com/hassaanmaqsood/opencad/main/examples/aerospace/tpms_rib_bracket.cdml"
  data-gui="true"
  data-gui-vars="flange_w,flange_h,bore_r"
  data-gui-exports="step,stl">
</opencad-viewer>
```

### 4. Python Usage

#### Option A: Install from GitHub via pip
Install the Python bindings directly from the repository:

```bash
pip install "git+https://github.com/hassaanmaqsood/opencad.git#subdirectory=bindings/python"
```

#### Option B: Run Headless with Wasmtime
Download `cad_kernel.wasm` from the GitHub Release page. Use the Python SDK with `wasmtime`:

```python
import opencad as cad

doc = (cad.cdml(units="mm")
    .var("width", 80.0, min=40.0, max=120.0)
    .var("height", 20.0)
    .var("radius", 10.0)
    .chart_xy("c_xy")
    .sketch("sk1", chart="c_xy")
        .rect_wire("w_out", width="ref(width)", height="50.0", role="outer")
        .circle_wire("w_hole", radius="ref(radius)", role="hole")
    .brep("b1")
        .sweep_extrude("sw1", sketch="sk1", z_expr="ref(height) * v")
    .probe("vol", type="volume", target="b1")
    .export_step("b1")
    .export_stl("b1", binary=True))

res = doc.evaluate()
print("Status:", res.status)
print("Volume (mm3):", res.probe("vol"))
step_string = res.to_step()
stl_bytes = res.to_stl()
```

### 5. Offline Single-File Studio

Download `opencad-portable.html` from the release page. Double-click the file to open the CAD studio in your web browser. The file requires no server, no internet connection, and no installation.

### 6. Microcontrollers & Embedded Systems (`opencad-edge` — Experimental)

An experimental freestanding C99/C++17 library lives in [`packages/edge-sdk/`](./packages/edge-sdk) (packaged as `opencad-edge` for PlatformIO, Arduino Library Manager, ESP-IDF, and CMake) for ESP32, AVR, RISC-V, RP2040, and STM32 without CDML or dynamic memory allocation. A complete handheld hardware example driving an `ESP32-C3 SuperMini` + `128×64 SSD1306 OLED` + `KY-023` thumbstick lives in [`examples/esp32c3-oled-cad/`](./examples/esp32c3-oled-cad). See [`docs/guide/esp32c3-oled-cad.md`](./docs/guide/esp32c3-oled-cad.md), [`packages/edge-sdk/README.md`](./packages/edge-sdk/README.md), and [`docs/guide/edge-sdk.md`](./docs/guide/edge-sdk.md) for profile sizing (`TINY` / `COMPACT` / `FULL`) and hardware caveats.

---

## Stability Notice

OpenCAD is in active development. Core operations pass verification tests (`203/203` native Zig zero-leak unit tests and 10 automated verification gates), while six areas remain experimental:

1. **Nonlinear Constraint Solver:**
   Householder QR and damped Gauss-Newton converge reliably on orthogonal and standard engineering profiles. Over-constrained sketches or near-collinear tangent chains may still diverge.

2. **CSG Mesh Booleans:**
   Conformal Red-Green pre-refinement, shared per-edge zero-crossing caching, post-boolean needle collapse, and explicit coplanar/tangent diagnostic guards (`ERR_BOOLEAN_COPLANAR` / `ERR_BOOLEAN_TANGENT`) stabilize standard volumetric intersections. Coplanar overlaps, tangent contacts, and curved multi-part hybrid B-Rep × Implicit seams can still retain minor chord-mismatch rim edges or emit structured diagnostic errors.

3. **Edge Fillets:**
   Rolling-ball fillets operate on uniform convex and concave edges. Multi-edge apex corners and variable-radius sweeps with high curvature may fail.

4. **Helical Threads and `cad_op_thread`:**
   CDML models build threads through revolved ridge profiles or helical `SE(3)` sweeps supporting up to `1025` adaptive stations, automatic self-intersection curvature guards ($r_{\text{profile}} < \text{pitch} / (2\pi)$), and heap spillover above `0x600000`. However, the standalone C-ABI function `cad_op_thread` remains an unimplemented stub (`CAD_STATUS_ERROR_NOT_IMPLEMENTED`) until full B-Rep helical boolean cutting is ready.

5. **CDML Schema:**
   The XML schema (`cdml` v1.0, `CDML-C`, `<section-view>`) and TypeScript/Python builders will evolve before version 2.1. Do not expect long-term API stability yet.

6. **Embedded Edge SDK (`packages/edge-sdk` / `opencad-edge`):**
   An experimental zero-heap C99/C++17 extraction (`float` precision, coarse fixed-grid Surface Nets, zero CDML requirement) for microcontrollers such as ESP32, AVR, RISC-V, RP2040, and STM32. It omits NURBS, the 2D QR constraint solver, and STEP export, and APIs/profile defaults may change before version 2.0.

---

## Known Issues

- **Residual Hybrid B-Rep / Implicit CSG Rim Gaps:** Conformal Red-Green pre-refinement, shared per-edge zero-crossing caching, 6-pass progressive T-junction seam splitting, and degenerate-facet stripping eliminated all degenerate facets across the 22-model suite (`degen = 0` on 22/22 models) and all needle slivers on the Studio welcoming model (`DEFAULT_TORUS_CDML`: `openE = 0`, `nmE = 0`, `needles(>20) = 0`), while reducing hybrid `<csg>` `B-Rep CSG Diff` open edges by 76% (`452 → 107`, `nmE = 0`). Complex curved hybrid `<csg>` intersections (e.g., `vented_brake_rotor`, `tpms_metamaterial_core`) still retain minor chord-mismatch open seam edges between faceted B-Rep strips and analytic implicit surfaces. Pure `<brep>` and `<implicit>` models are unaffected.

---

## Product Roadmap

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                          OpenCAD Upcoming Roadmap                             │
├───────────────────────────────────────┬───────────────────────────────────────┤
│ Hybrid CSG Collar & SSI Stitching     │ Runtime Config & Guardrails           │
│ • Analytic SSI trim curves            │ • Runtime C-ABI / SDK config struct   │
│ • Zero open edges on curved B-Rep/SDF │ • Per-model CDML budget & fuel limit  │
├───────────────────────────────────────┼───────────────────────────────────────┤
│ Visual Programming (Blockly)          │ Queries & Multi-Part Assemblies       │
│ • Blockly & node-graph block schema   │ • Post-model face/edge/mass queries   │
│ • 1:1 bidirectional CDML v1.1 mapping │ • Kinematic mates, collisions & BOM   │
├───────────────────────────────────────┴───────────────────────────────────────┤
│ Interactive Documentation & 3D Software Bridges                               │
│ • Expanded WebGL recipes · Blender Geometry Nodes, FreeCAD & KiCad bridges   │
└───────────────────────────────────────────────────────────────────────────────┘
```

1. **Analytic Surface-Surface Intersection & Hybrid CSG Collar Stitching:**
   Compute exact curved surface-surface intersection trim curves and stitch faceted B-Rep collars against implicit surfaces to eliminate residual open seam edges on multi-part hybrid `<csg>` cuts.

2. **Runtime Kernel Configuration & Fail-Safe Resource Guardrails:**
   Add `cad_kernel_init_with_config(...)` C-ABI/SDK runtime overrides, optional per-model CDML `<config>` hints clamped to immutable host ceilings, hard leaf/triangle budgets, and deterministic evaluation fuel watchdogs (see [`ROADMAP.md`](./ROADMAP.md)).

3. **Visual Programming & Blockly Definitions for CDML:**
   Define a canonical block specification for **Google Blockly** and node-based visual editors mapping 1:1 to CDML declarative tags (`<var>`, `<sketch>`, `<brep>`, `<implicit>`, `<csg>`, `<variant-set>`, `<probe>`, `<section-view>`) for bidirectional visual-blocks $\leftrightarrow$ `.cdml` authoring.

4. **Post-Model Feature Queries & Multi-Part Assemblies:**
   Expose post-evaluation queries for face/edge geometry, clearances, bounding boxes, surface area, mass/center-of-mass, and minimum distance, plus declarative multi-part assemblies with mate connectors (coincident, coaxial, planar, revolute/prismatic limits), interference checks, and BOM extraction.

5. **Interactive Documentation & 3D Software Integration:**
   Expand live interactive WebGL CAD recipes and build native import/export bridges for Blender Geometry Nodes, FreeCAD feature trees, and KiCad PCB-to-enclosure workflows.

---

## Build and Verification

OpenCAD verifies mathematical precision, memory safety, and code requirements using automated test gates.

### 1. Build the Kernel and Run Native Tests
Compile the Zig kernel and run the unit tests:

```bash
cd kernel-zig
zig build test                        # Runs 203 unit tests with memory leak checks
zig build -Doptimize=ReleaseFast      # Compiles cad_kernel.wasm
```

### 2. Run Verification Gates
Execute all verification gates:

```bash
./scripts/verify_gates.sh all
```

| Gate | Target | Scope |
| :--- | :--- | :--- |
| **Gate 0** | Zero-Primitive Law | Verifies zero hardcoded box or cylinder meshes in the kernel. |
| **Gate 0B**| Anti-Cheat Scan | Scans AST and symbols to prevent hardcoded outputs. |
| **Gate 1** | WebAssembly Geometry | Verifies geometry generation occurs in WASM without JS fallbacks. |
| **Gate 2** | Native Zig Tests | Runs 203 native tests with zero memory leaks. |
| **Gate 3** | C-ABI Verification | Tests the C-ABI evaluation and export exports in Node.js without a browser DOM. |
| **Gate 3B**| CDML Compiler | Tests CDML normative models, assertions, and parameter updates. |
| **Gate 4** | Shared Memory | Verifies data transfer across the single shared memory buffer. |
| **Gate 5** | Python Execution | Verifies the Python builder and headless wasmtime evaluation. |
| **Gate 7** | Mesh Manifoldness | Verifies STL/mesh Euler-Poincaré invariants, zero boundary edges, and outward normals. |
| **Gate 6** | Browser E2E Tests | Runs Playwright tests for responsive layout and 60-FPS WebGL rendering. |

---

## Documentation Index

- [**User Guide & Getting Started (`docs/guide/index.md`)**](./docs/guide/index.md) — Studio overview, [platform quickstarts](./docs/guide/getting-started.md), [interactive CDML recipes](./docs/guide/recipes.md), and the [22-model examples catalog](./docs/guide/examples.md).
- [**Interactive Showcase (`docs/guide/showcase.md`)**](./docs/guide/showcase.md) — Live Studio embeds, pure-Zig `a3drlib` PNG/SVG/DXF renders, `<section-view>` slicing, and benchmark summary.
- [**Peer-Kernel Benchmarks (`docs/guide/benchmarks.md`)**](./docs/guide/benchmarks.md) — Reproducible comparison against Manifold, OpenCASCADE.js, and OpenSCAD WASM ([harness](./benchmarks/README.md)).
- [**Architecture Guide (`docs/guide/architecture.md`)**](./docs/guide/architecture.md) — Technical description of linear memory, C-ABI functions, constraint solver, `BrepBvh`, and contouring algorithms.
- [**Mathematical Foundations (`docs/guide/math-foundations.md`)**](./docs/guide/math-foundations.md) — Dual-Ring SSA (`Dual`/`Dual3`), Rvachev $R_\alpha$ $C^1$ blends, and Shewchuk exact predicates.
- [**Edge SDK (`docs/guide/edge-sdk.md`) & ESP32-C3 OLED Example**](./docs/guide/esp32c3-oled-cad.md) — Zero-heap C99/C++17 microcontroller CAD subset ([SDK README](./packages/edge-sdk/README.md), [hardware example](./examples/esp32c3-oled-cad/README.md)).
- [**OpenCAD Design System (`docs/guide/design-system.md`)**](./docs/guide/design-system.md) — Zero-Box layout, Cobalt Azure color system, and `IBM Plex Mono` typography.
- [**CDML v1.0 Specification (`docs/reference/cdml-spec.md`)**](./docs/reference/cdml-spec.md) — Specification for the Computational Design Markup Language.
- [**Solver Field ABI v1 (`docs/reference/solver-field-abi.md`)**](./docs/reference/solver-field-abi.md) — Bidirectional `SharedArrayBuffer` (`0x1F0000`) scalar field layout for FEM × CAD coupling.
- [**Engineering Roadmap (`ROADMAP.md`)**](./ROADMAP.md) — Kernel configuration policy (`opencad.config.json`), runtime budgets, and upcoming milestones.
- [**Skill Guide (`docs/reference/skill.md` / public `skill.md`)**](https://hassaanmaqsood.github.io/opencad/skill.md) — Complete usage, troubleshooting, and code examples for all languages ([repo copy](./docs/reference/skill.md)).
- [**Announcements & Changelog (`docs/announcements/index.md`)**](./docs/announcements/index.md) — Release news, [FEAScript × OpenCAD Thermal Loop](./docs/announcements/feascript-thermal-loop.md), [`opencad-edge` Handheld CAD](./docs/announcements/esp32c3-handheld-cad.md), and [Changelog](./docs/announcements/changelog.md).
- [**API Header (`abi/cad_kernel.h`)**](./abi/cad_kernel.h) — C header file defining kernel functions and data structures.
