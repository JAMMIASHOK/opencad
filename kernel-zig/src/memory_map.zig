const std = @import("std");
const builtin = @import("builtin");

pub const MAGIC_OCAD: u32 = 0x4F434144; // "OCAD"
pub const MAGIC_OCFD: u32 = 0x4446434F; // "OCFD" (OpenCAD Field Buffer ABI v1)
pub const VERSION_2: u32 = 2;
pub const FIELD_ABI_VERSION_1: u16 = 1;
pub const FIELD_DTYPE_F32: u16 = 0;
pub const FIELD_DTYPE_F64: u16 = 1;
pub const FIELD_FLAG_HAS_BBOX: u32 = 1 << 0;
pub const FIELD_FLAG_READY: u32 = 1 << 1;

pub const CONTROL_BLOCK_OFFSET: usize = 0x000000;
pub const SOLID_ARENA_OFFSET: usize = 0x001000;
pub const TESS_BUFFER_OFFSET: usize = 0x0F0000;
pub const FIELD_BUFFER_OFFSET: usize = 0x1F0000;
pub const SCRATCH_OFFSET: usize = 0x3F0000;
pub const FIELD_BUFFER_MAX_BYTES: usize = SCRATCH_OFFSET - FIELD_BUFFER_OFFSET; // 2 MiB (0x200000)
pub const DIAGNOSTIC_OFFSET: usize = 0x5EC000;

pub const FieldSlotHeader = extern struct {
    magic: u32 = MAGIC_OCFD, // 0x00
    version: u16 = FIELD_ABI_VERSION_1, // 0x04
    dtype: u16 = FIELD_DTYPE_F32, // 0x06 (0=f32, 1=f64)
    grid_x: u32 = 0, // 0x08
    grid_y: u32 = 0, // 0x0C
    grid_z: u32 = 0, // 0x10
    payload_offset: u32 = 64, // 0x14 (bytes from FIELD_BUFFER_OFFSET, >= 64, 8B aligned)
    flags: u32 = 0, // 0x18 (bit 0: HAS_BBOX, bit 1: READY)
    generation: u32 = 0, // 0x1C (atomic write sequence counter)
    min_x: f32 = 0.0, // 0x20
    min_y: f32 = 0.0, // 0x24
    min_z: f32 = 0.0, // 0x28
    max_x: f32 = 0.0, // 0x2C
    max_y: f32 = 0.0, // 0x30
    max_z: f32 = 0.0, // 0x34
    semantic: u32 = 0, // 0x38 (0=scalar, 1=temperature, 2=von_mises_stress, 3=disp)
    reserved: u32 = 0, // 0x3C
};

comptime {
    if (@sizeOf(FieldSlotHeader) != 64) {
        @compileError("FieldSlotHeader must be exactly 64 bytes");
    }
}

pub const TESS_HEADER_SIZE: usize = 0x80;
pub const TESS_INLINE_PAYLOAD_OFFSET: usize = TESS_BUFFER_OFFSET + TESS_HEADER_SIZE; // 0x0F0080
pub const TESS_INLINE_MAX_BYTES: usize = FIELD_BUFFER_OFFSET - TESS_INLINE_PAYLOAD_OFFSET; // 0x0FFF80
pub const HEAP_BASE_OFFSET: usize = 0x600000;

pub const ControlBlock = extern struct {
    magic: u32 = MAGIC_OCAD,
    version: u32 = VERSION_2,
    solid_arena_offset: u32 = @intCast(SOLID_ARENA_OFFSET),
    tess_buffer_offset: u32 = @intCast(TESS_BUFFER_OFFSET),
    field_buffer_offset: u32 = @intCast(FIELD_BUFFER_OFFSET),
    scratch_offset: u32 = @intCast(SCRATCH_OFFSET),
    active_solid_count: u32 = 0,
    tess_generation_counter: u32 = 0,
    reserved: [8]u32 = [_]u32{ 0, 0, 0, 0, 0, 0, 0, 0 }, // 32 bytes reserved padding to 64 bytes total
};

comptime {
    if (@sizeOf(ControlBlock) != 64) {
        @compileError("ControlBlock must be exactly 64 bytes");
    }
}

// Simulated memory buffer for native test mode (256 pages = 16 MB for inline + heap spillover tests)
var simulated_native_mem: [0x1000000]u8 align(16) = std.mem.zeroes([0x1000000]u8);

pub fn initControlBlock() void {
    const cb = ControlBlock{
        .magic = MAGIC_OCAD,
        .version = VERSION_2,
        .solid_arena_offset = @intCast(SOLID_ARENA_OFFSET),
        .tess_buffer_offset = @intCast(TESS_BUFFER_OFFSET),
        .field_buffer_offset = @intCast(FIELD_BUFFER_OFFSET),
        .scratch_offset = @intCast(SCRATCH_OFFSET),
        .active_solid_count = 0,
        .tess_generation_counter = 0,
        .reserved = [_]u32{ 0, 0, 0, 0, 0, 0, 0, 0 },
    };
    if (builtin.target.cpu.arch == .wasm32) {
        const dest: [*]allowzero volatile u8 = @ptrFromInt(CONTROL_BLOCK_OFFSET);
        const src: [*]const u8 = @ptrCast(&cb);
        for (0..@sizeOf(ControlBlock)) |i| {
            dest[i] = src[i];
        }
    } else {
        @memcpy(simulated_native_mem[0..@sizeOf(ControlBlock)], std.mem.asBytes(&cb));
    }
}

pub fn getControlBlock() *allowzero const ControlBlock {
    if (builtin.target.cpu.arch == .wasm32) {
        return @ptrFromInt(CONTROL_BLOCK_OFFSET);
    } else {
        return @ptrCast(@alignCast(&simulated_native_mem[0]));
    }
}

pub fn getMemorySlice(offset: usize, len: usize) []u8 {
    if (builtin.target.cpu.arch == .wasm32) {
        const ptr: [*]u8 = @ptrFromInt(offset);
        return ptr[0..len];
    } else {
        return simulated_native_mem[offset..offset + len];
    }
}

pub fn incTessGenCounter() void {
    if (builtin.target.cpu.arch == .wasm32) {
        const ptr: *allowzero volatile u32 = @ptrFromInt(0x001C);
        ptr.* +%= 1;
    } else {
        const val = std.mem.readInt(u32, simulated_native_mem[0x001C..0x0020], .little);
        std.mem.writeInt(u32, simulated_native_mem[0x001C..0x0020], val +% 1, .little);
    }
}

test "ControlBlock initialization and layout" {
    initControlBlock();
    const cb = getControlBlock();
    try std.testing.expectEqual(MAGIC_OCAD, cb.magic);
    try std.testing.expectEqual(VERSION_2, cb.version);
    try std.testing.expectEqual(@as(u32, 0x001000), cb.solid_arena_offset);
    try std.testing.expectEqual(@as(u32, 0x0F0000), cb.tess_buffer_offset);
    try std.testing.expectEqual(@as(u32, 0x1F0000), cb.field_buffer_offset);
    try std.testing.expectEqual(@as(u32, 0x3F0000), cb.scratch_offset);
}

test "FieldSlotHeader ABI v1 layout is 64 bytes with expected field offsets" {
    try std.testing.expectEqual(@as(usize, 64), @sizeOf(FieldSlotHeader));
    try std.testing.expectEqual(@as(usize, 0x00), @offsetOf(FieldSlotHeader, "magic"));
    try std.testing.expectEqual(@as(usize, 0x06), @offsetOf(FieldSlotHeader, "dtype"));
    try std.testing.expectEqual(@as(usize, 0x14), @offsetOf(FieldSlotHeader, "payload_offset"));
    try std.testing.expectEqual(@as(usize, 0x18), @offsetOf(FieldSlotHeader, "flags"));
    try std.testing.expectEqual(@as(usize, 0x20), @offsetOf(FieldSlotHeader, "min_x"));
    try std.testing.expectEqual(@as(usize, 0x38), @offsetOf(FieldSlotHeader, "semantic"));
}
