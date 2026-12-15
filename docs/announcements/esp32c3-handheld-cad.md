# Handheld 3D Parametric CAD on a $2 ESP32-C3 & 128×64 OLED
*December 2026 · Hardware Prototype & Edge Showcase*

What does it take to run **real CSG solid modeling, Surface Nets reconstruction, Z-occluded edge projection, and parametric feature editing** inside a microcontroller with zero dynamic heap allocation and a sub-`$5` BOM?

[`examples/esp32c3-oled-cad/`](https://github.com/hassaanmaqsood/opencad/tree/main/examples/esp32c3-oled-cad) is an open hardware reference firmware built directly on top of [`packages/edge-sdk` (`opencad-edge`)](/guide/edge-sdk), running natively on an **`HW-466AB ESP32-C3 SuperMini`** (`160 MHz` single-core RISC-V), a **`0.96" 128×64 I2C SSD1306 OLED`**, and a **`KY-023` thumbstick**.

![ESP32-C3 OLED 6-Screen UI Strip](/assets/edge/oled-ui-strip.png)

> **Bench Hardware Demo (Pre-Joystick Orbit Build):** Insert your physical ESP32-C3 + 128×64 OLED bench photo or short video clip here (`<!-- Hardware bench media slot -->`). The firmware compiles cleanly both with the KY-023 thumbstick (`GPIO0`/`GPIO1`/`GPIO10`) and standalone serial/auto-orbit mode (`-D` overrides in `board_config.h`).

---

## Why Outline-Only CAD Edges Beat Shaded Triangles at 128×64

On a monochrome `128×64` display (`8,192` total pixels), naive flat-shaded or dithered triangle meshes turn small cylindrical fillets and bores into visual static. By adapting the edge classification and depth occlusion logic from OpenCAD's `a3drlib` port into a `1-bit` tile rasterizer:

- **Default Render (`CAM Outline`):** Displays **only sharp creases, B-Rep face seams, and live silhouettes** tested against the frame's Z-buffer—suppressing coplanar mesh diagonals cleanly.
- **On-Demand Toggles:** Press `h` on serial (or switch via `KERN`) to overlay **dashed hidden edges** for internal bores, or `s` for `4×4` Bayer shading.

---

## Designing a Thumbstick-First CAD UX (`140 ms` LOD Scrubbing)

Navigating nested text menus on an analog thumbstick hides the 3D part you are trying to model. Instead, the UI keeps the viewport live at all times using 4 gestures:

1. **Viewport-First Camera (`[ORB]`, `[PAN]`, `[ZOM]`):** Short-clicking `SW` cycles camera sub-modes, while an X-flick in `[ZOM]` snaps across `ISO → TOP → FRT → RGT`.
2. **Hold `SW` + Flick Marking Menu:** An 8-way radial overlay opens directly over the frozen mesh—cardinals select `+ADD` (`BOX`/`CYL`/`SPH`/`TOR`/`SKT`/`TPMS`), `OPS` (`UNION`/`DIFF`/`INT`/`FILLET`), `TREE`, and `XFM`; corners trigger `UNDO`, `KERN`, `VIEW`, and `SAVE`.
3. **3-Zone Velocity Scrubber + Interactive LOD:** Re-evaluating a `14³` Surface Nets CSG boolean on every ADC poll would tank frame rate on a single `160 MHz` core. Instead, deflecting the stick while editing renders a **fast wireframe bounding proxy + dashed edit axis guide at 30+ FPS**, automatically committing full watertight OpenCAD tessellation **`140 ms`** after the stick returns to center.
4. **USB Serial → Browser 3D Studio Handoff:** Pressing `SAVE` (or `e` over `115200` baud serial) streams canonical **CDML v1.0 XML** straight out of the microcontroller so any rough edge sketch can be pasted directly into OpenCAD Studio for AP214 STEP export, 4-layer SVG/DXF drawings, or FEA coupling.

---

## Get Started & Flash Your Own Board

- Step-by-step wiring diagram (`3V3` KY-023 safety guide), PlatformIO commands, and gesture chart: **[ESP32-C3 OLED Hardware Guide](/guide/esp32c3-oled-cad)**
- Reusable zero-heap microcontroller library (`TINY` `0 B` `.bss` through `FULL` `64 KB` `.bss`): **[Edge SDK Guide](/guide/edge-sdk)**
- Complete firmware source: [`examples/esp32c3-oled-cad/`](https://github.com/hassaanmaqsood/opencad/tree/main/examples/esp32c3-oled-cad)
