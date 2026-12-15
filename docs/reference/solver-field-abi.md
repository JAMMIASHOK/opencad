# Bidirectional Solver Field ABI Specification v1 (`OCFD`)

OpenCAD enables closed-loop multi-physics co-design (structural stress, thermal conduction, fluid flow, compliance) by sharing a single zero-copy `WebAssembly.Memory` (`SharedArrayBuffer`) between the Zig CAD kernel and external CAE solvers such as FEAScript.

No JSON serialization or array copying occurs across the CAD–CAE boundary: solvers read the tessellated solid geometry and domain bounding box at `0x0F0000` and write scalar field solutions directly into the 2 MiB Field Buffer at `0x1F0000`, which CDML expressions and `<probe>` queries sample via trilinear `Dual3` automatic differentiation.

---

## 1. SharedArrayBuffer Memory Map

| Region | Start Offset | Size | Purpose |
| :--- | :--- | :--- | :--- |
| **Control Block** | `0x000000` | `64 B` | `"OCAD"` magic, version `2`, buffer base pointers, `tess_generation_counter` |
| **Solid Arena** | `0x001000` | `956 KB` | Kernel internal solid handle metadata |
| **Tessellation Buffer** | `0x0F0000` | `1 MiB` (inline) | `128 B` header + flat `Float32Array` positions/normals, `Uint32Array` indices, 192-bit `TopoId`s, and `f64[6]` bounding box at `0x0F0020..0x0F0050` |
| **Field Buffer (`OCFD`)** | `0x1F0000` | `2 MiB` | Bidirectional solver scalar field slot (`0x1F0000 .. 0x3EFFFF`) |
| **Scratch / Export Buffers** | `0x3F0000` | `~2 MiB` | STEP AP214 (`0x3F0000`), STL (`0x4F0000`), JSON diagnostics (`0x5EC000`) |
| **Dynamic Heap Base** | `0x600000` | Up to `4096` pages (`256 MiB`) | Tier-2 spillover for dense meshes & exports |

> [!NOTE]
> Constants are defined canonically in [memory_map.zig](file:///media/hassaan/x/coding/open-cad/kernel-zig/src/memory_map.zig) and [cad_kernel.h](file:///media/hassaan/x/coding/open-cad/abi/cad_kernel.h).

---

## 2. Fixed 64-Byte `FieldSlotHeader` Binary Layout (`0x1F0000`)

When the first 4 bytes at `0x1F0000` equal `0x4446434F` (ASCII `"OCFD"`, little-endian) and `version == 1`, the kernel decodes the self-describing header (`cad_field_slot_header_t`):

| Offset | Type | Field | Description |
| :--- | :--- | :--- | :--- |
| `0x00` | `u32` | `magic` | `0x4446434F` (`"OCFD"`) |
| `0x04` | `u16` | `version` | `1` (`CAD_FIELD_ABI_VERSION_1`) |
| `0x06` | `u16` | `dtype` | `0` = IEEE 754 `float32` (`4 B/voxel`), `1` = IEEE 754 `float64` (`8 B/voxel`) |
| `0x08` | `u32` | `grid_x` | Number of sample grid nodes along X ($\ge 2$) |
| `0x0C` | `u32` | `grid_y` | Number of sample grid nodes along Y ($\ge 2$) |
| `0x10` | `u32` | `grid_z` | Number of sample grid nodes along Z ($\ge 2$) |
| `0x14` | `u32` | `payload_offset` | Byte offset from `0x1F0000` to voxel payload ($\ge 64$, 8-byte aligned) |
| `0x18` | `u32` | `flags` | Bit `0` (`0x1`): `HAS_BBOX`, Bit `1` (`0x2`): `READY` |
| `0x1C` | `u32` | `generation` | Monotonic atomic sequence counter incremented after writing payload |
| `0x20` | `f32` | `min_x` | Domain minimum X (mm) |
| `0x24` | `f32` | `min_y` | Domain minimum Y (mm) |
| `0x28` | `f32` | `min_z` | Domain minimum Z (mm) |
| `0x2C` | `f32` | `max_x` | Domain maximum X (mm) |
| `0x30` | `f32` | `max_y` | Domain maximum Y (mm) |
| `0x34` | `f32` | `max_z` | Domain maximum Z (mm) |
| `0x38` | `u32` | `semantic` | `0` = generic scalar, `1` = temperature (°C), `2` = von Mises stress (MPa), `3` = displacement magnitude (mm) |
| `0x3C` | `u32` | `reserved` | Reserved (`0`) |

### Voxel Memory Indexing

Both `float32` and `float64` grids use C/row-major `(Z, Y, X)` layout starting at `0x1F0000 + payload_offset`:

```text
element_index = (iz * grid_y * grid_x) + (iy * grid_x) + ix
byte_offset   = 0x1F0000 + payload_offset + element_index * (dtype == 1 ? 8 : 4)
```

- **Capacity limit**: `payload_offset + grid_x * grid_y * grid_z * sizeof(T) <= 0x200000` (`2 MiB`).
- **Dual3 Trilinear Differentiation**: `field_scalar(slot, x, y, z, default)` computes exact analytical spatial gradients $(\partial f/\partial x, \partial f/\partial y, \partial f/\partial z)$ across the trilinear voxel cell with `CLAMP_TO_EDGE` boundary behavior.

---

## 3. Legacy Raw `Float32Array` Fallback

For backward compatibility with early demos such as `examples/feascript-loop/`, if bytes `0x1F0000..0x1F0003` do **not** equal `0x4446434F`, OpenCAD falls back to reading raw contiguous little-endian `f32` voxels starting directly at `0x1F0000` using `<field-slot grid-x="..." grid-y="..." grid-z="..."/>` dimensions and the bounding box at `0x0F0020`.

---

## 4. Solver Synchronization & Reference Implementation

1. Solver writes `flags` with `READY` cleared (or increments `generation` to an odd work-in-progress counter).
2. Solver populates the voxel `Float32Array` or `Float64Array` at `0x1F0000 + payload_offset`.
3. Solver writes `grid_{x,y,z}`, `min_{x,y,z}`, `max_{x,y,z}`, sets `flags = HAS_BBOX | READY` (`0x3`), and calls `Atomics.add(i32View, (0x1F001C) >> 2, 1)`.
4. Host triggers `cdml_eval_document` (or `cdml_set_var`) so OpenCAD samples the updated field in `<probe>` and `<implicit>` expressions.

```js
// JavaScript reference writer for Float64Array Field ABI v1 at 0x1F0000
const FIELD_BASE = 0x1F0000;
const PAYLOAD_OFF = 64;
const dv = new DataView(memory.buffer, FIELD_BASE, 64);

dv.setUint32(0x00, 0x4446434F, true); // "OCFD"
dv.setUint16(0x04, 1, true);          // version 1
dv.setUint16(0x06, 1, true);          // dtype = f64
dv.setUint32(0x08, gx, true);
dv.setUint32(0x0C, gy, true);
dv.setUint32(0x10, gz, true);
dv.setUint32(0x14, PAYLOAD_OFF, true);
dv.setUint32(0x18, 0x01, true);       // HAS_BBOX (not yet READY)
dv.setFloat32(0x20, bbox[0], true);
dv.setFloat32(0x24, bbox[1], true);
dv.setFloat32(0x28, bbox[2], true);
dv.setFloat32(0x2C, bbox[3], true);
dv.setFloat32(0x30, bbox[4], true);
dv.setFloat32(0x34, bbox[5], true);
dv.setUint32(0x38, 2, true);          // semantic = von_mises_stress

const payload = new Float64Array(memory.buffer, FIELD_BASE + PAYLOAD_OFF, gx * gy * gz);
payload.set(vonMisesGrid);

dv.setUint32(0x18, 0x03, true);       // HAS_BBOX | READY
Atomics.add(new Int32Array(memory.buffer), (FIELD_BASE + 0x1C) >> 2, 1);
```

See the full closed-loop structural co-design example in `examples/feascript-cantilever/`.
