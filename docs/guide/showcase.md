# Interactive Showcase & Capabilities

Explore OpenCAD's mathematical kernel live in the browser: hybrid **B-Rep (`0b00`)**, **CSG (`0b01`)**, and **Implicit SDF / TPMS (`0b10`)** solids evaluated inside a `377 KB` Brotli Zig/WASM binary (`16.9 ms` cold start in Chromium) over a single `SharedArrayBuffer`.

---

## 1. Live Interactive 3D & Parametric Studio Embeds

Use the embedded sliders below to mutate CDML `<var>` values directly against the Zig/WASM kernel, or click **Launch 3D Studio** to inspect the `Section` plane slicer (`XY`/`XZ`/`YZ` radio chips, click active chip twice to flip normal) and live `Capture` modal (`PNG` / `SVG` / `DXF` in matched Z-Up orientation).

### Hybrid B-Rep + Implicit TPMS Metamaterial Bracket
<div class="vp-raw" style="margin: 14px 0 24px 0; border: 1px solid var(--vp-c-divider); border-radius: 10px; overflow: hidden;">
  <iframe
    src="/opencad/studio/?embed=true&src=/opencad/examples/aerospace/tpms_rib_bracket.cdml&gui=true&code-toggle=false&params-toggle=false"
    width="100%"
    height="460"
    style="border: 0; display: block;"
    loading="lazy"
    title="TPMS Metamaterial Bracket Interactive Viewer">
  </iframe>
</div>

### Metric Helical Thread (`SE(3)` Analytical Sweep)
<div class="vp-raw" style="margin: 14px 0 24px 0; border: 1px solid var(--vp-c-divider); border-radius: 10px; overflow: hidden;">
  <iframe
    src="/opencad/studio/?embed=true&src=/opencad/examples/fabrication/iso_metric_bolt.cdml&gui=true&code-toggle=false&params-toggle=false"
    width="100%"
    height="440"
    style="border: 0; display: block;"
    loading="lazy"
    title="ISO Metric Bolt Interactive Viewer">
  </iframe>
</div>

---

## 2. Deterministic Multi-Format Pipeline (`a3drlib` + Section Slicer)

Every model evaluated by `cad_kernel.wasm` feeds **pure-Zig headless vector & raster exporters** with zero headless browser or GPU dependency (`opencad render` & `opencad section`):

| Pure-Zig CPU Raster (`PNG`) | 4-Layer HLR Vector (`SVG` / `DXF`) | Dynamic Cross-Section (`<section-view>`) |
| :---: | :---: | :---: |
| ![NEMA Motor Mount CPU Raster](/assets/showcase/nema-iso.png) | ![NEMA Motor Mount 4-Layer HLR SVG](/assets/showcase/nema-hlr.svg) | ![Flanged Bushing Cross-Hatched Section](/assets/showcase/bushing-section.svg) |
| Z-buffered shaded faces + AA creases & centerlines | Semantic `visible`, `hidden`, `silhouette`, `centerline` layers | Exact triangle-plane cut + ANSI31 45° hatch + background HLR |

---

## 3. Closed-Loop Multi-Physics & Edge Microcontrollers

- **Zero-Copy Browser FEM × CAD (`SharedArrayBuffer` ABI v1):** Solve 2D/3D PDEs directly in JavaScript (`FEAScript v0.4.1`) and inject nodal scalar stress/temperature fields into WASM slot `0x1F0000` so CDML adapts wall thickness in one closed loop.
  - [Launch Live FEAScript Thermal Loop ↗](/feascript-demo.html) · [Thermal Walkthrough](/announcements/feascript-thermal-loop) · [Solver Field ABI v1 Spec](/reference/solver-field-abi)
- **Zero-Heap CAD on `$2` Silicon (`ESP32-C3` + `128×64` OLED):** Compile the C99/C++17 Edge SDK (`0 B`–`64 KB` static `.bss`) directly on microcontrollers with outline-only Z-occluded `a3drlib` rendering, thumbstick editing, and USB Serial CDML export into Desktop Studio.
  - [ESP32-C3 OLED Hardware Guide](/guide/esp32c3-oled-cad) · [Hardware Announcement](/announcements/esp32c3-handheld-cad)

![ESP32-C3 OLED 6-Screen UI Strip](/assets/edge/oled-ui-strip.png)

---

## 4. Reproducible Peer-Kernel Snapshot (`Node.js` + `Chromium`)

Measured over 50 runs on identical scenes against `OpenCASCADE.js v1.1.1`, `OpenSCAD WASM v1.2.0`, and `Manifold v4.0.0` ([full benchmark report & caveats](/guide/benchmarks)):

| Metric | OpenCAD (`Zig/WASM`) | Manifold (`C++/WASM`) | OpenSCAD WASM | OpenCASCADE.js (`OCCT`) |
| :--- | :---: | :---: | :---: | :---: |
| **WASM Footprint (Brotli)** | **`377 KB`** | `194 KB` | `2,989 KB` | `11,011 KB` |
| **Cold-Start (Node / Chromium)** | **`16.1 ms` / `16.9 ms`** | `9.4 ms` / N/A | `202.8 ms` | `1,863.7 ms` |
| **S3 Helical Coil (`16.9 ms` OCCT vs Zig)** | **`18.5 ms`** | `16.9 ms` | `1,979.3 ms` | `16,593.7 ms` |
| **S4 Implicit Gyroid (`TPMS`)** | **`189.9 ms`** | `950.2 ms` | *N/A* | *N/A* |
| **S5 Bidirectional Field Coupling** | **`452.7 ms`** *(SharedMemory)* | *N/A* | *N/A* | *N/A* |
