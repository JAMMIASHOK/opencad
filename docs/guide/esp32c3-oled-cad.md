# ESP32-C3 OLED Handheld CAD Example (`examples/esp32c3-oled-cad`)

Run a zero-heap **B-Rep + Implicit R-function CSG + Sketch-to-Extrude CAD engine** natively on an **`HW-466AB ESP32-C3 SuperMini`** (`160 MHz` RISC-V, `400 KB` SRAM), rendered on a **`0.96" 128×64 I2C SSD1306 OLED`** with interactive camera orbit, feature-tree editing, and parameter scrubbing from a single **`KY-023` thumbstick**.

This example builds directly against [`packages/edge-sdk/`](https://github.com/hassaanmaqsood/opencad/tree/main/packages/edge-sdk) (`opencad-edge` with `OC_PROFILE=3` and `OC_ENABLE_CDML_EXPORT=1`) and streams valid **CDML v1.0 XML** over USB serial directly into the desktop Web Studio.

![OpenCAD Edge 6-Screen OLED UI Strip](/assets/edge/oled-ui-strip.png)

> **Hardware Video Showcase Note:** Have a physical wiring clip or short bench video without the thumbstick? Place your clip/photo here (`<!-- Hardware OLED bench clip / photo slot -->`) when publishing to Hackaday or GitHub Pages.

---

## 1. Bill of Materials & Wiring

| Component | Part | Pin | ESP32-C3 SuperMini | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **MCU** | HW-466AB ESP32-C3 SuperMini | USB-CDC | Native USB (`/dev/ttyACM0`) | `160 MHz` single-core RISC-V |
| **Display** | 0.96" SSD1306 I2C OLED (`128×64`) | `VCC` / `GND` / `SDA` / `SCL` | `3V3` / `GND` / **`GPIO8`** / **`GPIO9`** | I2C `0x3C` (override via `-DOLED_SDA_PIN=...`) |
| **Joystick** | KY-023 Dual-Axis + Switch | `+5V(VCC)` / `GND` / `VRx` / `VRy` / `SW` | **`3V3`** / `GND` / **`GPIO0`** / **`GPIO1`** / **`GPIO10`** | Auto-calibrated deadzone on boot |
| *Optional* | Tactile Switch (`SHIFT/BACK`) | Pin A / Pin B | `GPIO3` / `GND` | Enable with `-DBTN_SHIFT_PIN=3` |

![ESP32-C3 SuperMini, SSD1306 OLED, and KY-023 Wiring Schematic](/assets/edge/wiring-esp32c3-oled.svg)

::: danger 3.3 V POWER WARNING
Power the KY-023 thumbstick strictly from **`3V3`** — **never `5V`**. ESP32-C3 GPIO pins are not 5 V-tolerant: feeding 5 V into the potentiometer wipers clips `ADC1` readings and risks damaging the chip. Use calibrated `ADC1` pins (`GPIO0`, `GPIO1`, `GPIO3`, `GPIO4`) and avoid `GPIO2` (boot strap) and `GPIO5` (`ADC2`).
:::

---

## 2. Build, Simulate & Flash with PlatformIO

```bash
cd examples/esp32c3-oled-cad

# 1. Build ESP32-C3 SuperMini firmware against packages/edge-sdk
pio run -e esp32c3_supermini

# 2. Flash over USB-CDC and open 115200 baud serial monitor
pio run -e esp32c3_supermini -t upload --upload-port /dev/ttyACM0
pio device monitor -b 115200 -p /dev/ttyACM0

# 3. Run host C++17 native simulator tests (no hardware required)
pio run -e native
```

---

## 3. 4-Gesture Thumbstick CAD Grammar

| Gesture | Behavior |
| :--- | :--- |
| **Free Stick (`VRx` / `VRy`)** | Cubic-curved Orbit / Pan / Zoom in `CAM`, 3-zone velocity parameter scrubbing in `EDT`/`XFM`, or snapped `1 mm` cursor in `SKT` |
| **Short Click (`SW < 220 ms`)** | Cycles `[ORB] → [PAN] → [ZOM]` in `CAM`, toggles node visibility in `TREE`, places polygon point in `SKT`, or commits `EDT` |
| **Hold `SW` + Flick + Release** | Pops the 8-way **Chorded Marking Menu** over the frozen mesh (`+ADD`, `OPS`, `TREE`, `XFM`, plus `UNDO`, `KERN`, `VIEW`, `SAVE`) |
| **Double Click `SW`** | Undoes last scene edit or exits back to `CAM` |

---

## 4. Serial Monitor Keys & CDML Handoff (`115200 baud`)

- `h` — Toggle hidden dashed lines over crisp visible CAD outlines (outline-only by default)
- `s` — Toggle `4×4` Bayer dithering vs. clean wireframe outline rendering
- `m` — Cycle active kernel mode (`HYBR` ↔ `BREP` ↔ `IMPL`)
- `t` — Toggle Split Feature Tree (`TREE`)
- `o` — Toggle idle auto-orbit
- `r` — Reset camera to Isometric
- `e` — Stream current scene as valid **CDML v1.0 XML** over Serial for pasting directly into the browser **OpenCAD 3D Studio** (upgrading to double-precision Zig/WASM geometry, 4-layer SVG/DXF drawings, and AP214 STEP export)
