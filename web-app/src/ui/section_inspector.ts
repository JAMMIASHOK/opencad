import * as THREE from 'three';
import { CadViewer } from '../renderer/viewer';
import { CadWorkerBridge } from '../worker/worker_bridge';

export interface SectionViewPreset {
  id: string;
  label: string;
  origin: [number, number, number];
  normal: [number, number, number];
  hatchSpacing: number;
  hatchAngle: number;
  includeBackground: boolean;
}

export class SectionInspector {
  private container: HTMLElement;
  private viewer: CadViewer;
  private bridge: CadWorkerBridge;
  private onTriggerDownload: (filename: string, content: string | Uint8Array, mime: string) => void;
  private onToggleStateChange?: (open: boolean) => void;

  private rootEl: HTMLDivElement;
  private presetSelect: HTMLSelectElement;
  private clipCheckbox: HTMLInputElement;
  private offsetSlider: HTMLInputElement;
  private offsetLabel: HTMLSpanElement;
  private canvas: HTMLCanvasElement;
  private readoutEl: HTMLDivElement;

  private isOpen = false;
  private normalSign = 1;
  private baseNormal = new THREE.Vector3(0, 0, 1);
  private activeNormal = new THREE.Vector3(0, 0, 1);
  private activeOrigin = new THREE.Vector3(0, 0, 0);
  private minOffset = -50;
  private maxOffset = 50;
  private halfU = 30;
  private halfV = 30;
  private hatchSpacing = 2.0;
  private hatchAngle = 45.0;
  private includeBg = true;
  private presets: SectionViewPreset[] = [];

  private lastGrid: Float32Array | null = null;
  private sliceTimer: number | null = null;

  constructor(options: {
    container: HTMLElement;
    viewer: CadViewer;
    bridge: CadWorkerBridge;
    onDownload: (filename: string, content: string | Uint8Array, mime: string) => void;
    onToggleStateChange?: (open: boolean) => void;
  }) {
    this.container = options.container;
    this.viewer = options.viewer;
    this.bridge = options.bridge;
    this.onTriggerDownload = options.onDownload;
    this.onToggleStateChange = options.onToggleStateChange;

    this.rootEl = document.createElement('div');
    this.rootEl.id = 'section-inspector-panel';
    this.rootEl.setAttribute('data-testid', 'section-inspector-panel');
    this.rootEl.style.cssText = [
      'display: none',
      'position: absolute',
      'left: 12px',
      'bottom: 48px',
      'width: 268px',
      'z-index: 40',
      'background: var(--bg-panel, rgba(255, 255, 255, 0.94))',
      'color: var(--text-primary, #18181b)',
      'border: 1px solid var(--border-color, #d4d4d8)',
      'border-radius: 6px',
      'box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14)',
      'backdrop-filter: blur(8px)',
      'font-family: "IBM Plex Mono", monospace',
      'font-size: 11px',
      'padding: 10px',
      'box-sizing: border-box',
      'user-select: none',
    ].join(';');

    this.rootEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--border-color,#e4e4e7);">
        <span style="font-weight:700;letter-spacing:0.04em;">SECTION &amp; 2D SDF</span>
        <button id="sec-close-btn" type="button" style="background:none;border:none;color:inherit;cursor:pointer;font-size:13px;padding:0 4px;">&#x2715;</button>
      </div>
      <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
        <select id="sec-preset-select" style="flex:1;font-family:inherit;font-size:11px;padding:3px 4px;border:1px solid var(--border-color,#d4d4d8);border-radius:4px;background:var(--bg-editor,#fff);color:inherit;"></select>
        <button id="sec-flip-btn" type="button" title="Flip Cutting Normal" style="font-family:inherit;font-size:11px;padding:3px 6px;border:1px solid var(--border-color,#d4d4d8);border-radius:4px;background:transparent;color:inherit;cursor:pointer;">Flip</button>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
          <input id="sec-clip-toggle" type="checkbox" checked />
          <span>3D Clip</span>
        </label>
        <span style="margin-left:auto;color:var(--text-muted,#52525b);">Offset: <strong id="sec-offset-val">0.0 mm</strong></span>
      </div>
      <input id="sec-offset-slider" type="range" min="-50" max="50" step="0.1" value="0" style="width:100%;margin-bottom:8px;cursor:ew-resize;" />
      <div style="position:relative;border:1px solid var(--border-color,#d4d4d8);border-radius:4px;overflow:hidden;background:#09090b;">
        <canvas id="sec-sdf-canvas" width="246" height="246" style="display:block;width:246px;height:246px;cursor:crosshair;"></canvas>
      </div>
      <div id="sec-sdf-readout" style="margin-top:5px;min-height:15px;color:var(--text-muted,#52525b);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        F(x,y,z): hover slice for value
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;">
        <button id="sec-dl-svg" type="button" style="flex:1;font-family:inherit;font-size:11px;font-weight:600;padding:4px 6px;border:1px solid var(--border-color,#d4d4d8);border-radius:4px;background:transparent;color:inherit;cursor:pointer;">Section SVG</button>
        <button id="sec-dl-dxf" type="button" style="flex:1;font-family:inherit;font-size:11px;font-weight:600;padding:4px 6px;border:1px solid var(--border-color,#d4d4d8);border-radius:4px;background:transparent;color:inherit;cursor:pointer;">Section DXF</button>
      </div>
    `;

    this.container.appendChild(this.rootEl);

    this.presetSelect = this.rootEl.querySelector('#sec-preset-select') as HTMLSelectElement;
    this.clipCheckbox = this.rootEl.querySelector('#sec-clip-toggle') as HTMLInputElement;
    this.offsetSlider = this.rootEl.querySelector('#sec-offset-slider') as HTMLInputElement;
    this.offsetLabel = this.rootEl.querySelector('#sec-offset-val') as HTMLSpanElement;
    this.canvas = this.rootEl.querySelector('#sec-sdf-canvas') as HTMLCanvasElement;
    this.readoutEl = this.rootEl.querySelector('#sec-sdf-readout') as HTMLDivElement;

    this.rootEl.querySelector('#sec-close-btn')?.addEventListener('click', () => this.setOpen(false));
    this.rootEl.querySelector('#sec-flip-btn')?.addEventListener('click', () => {
      this.normalSign *= -1;
      this.activeNormal.copy(this.baseNormal).multiplyScalar(this.normalSign);
      this.applyClipAndScheduleSlice(96);
    });
    this.clipCheckbox.addEventListener('change', () => this.applyClipAndScheduleSlice(96));
    this.presetSelect.addEventListener('change', () => this.selectPresetById(this.presetSelect.value));

    this.offsetSlider.addEventListener('input', () => {
      const off = Number(this.offsetSlider.value);
      this.activeOrigin.copy(this.baseNormal).multiplyScalar(off);
      this.offsetLabel.textContent = `${off.toFixed(1)} mm`;
      this.applyClipAndScheduleSlice(64);
    });
    this.offsetSlider.addEventListener('change', () => {
      this.applyClipAndScheduleSlice(96);
    });

    this.rootEl.querySelector('#sec-dl-svg')?.addEventListener('click', () => this.downloadSection('svg'));
    this.rootEl.querySelector('#sec-dl-dxf')?.addEventListener('click', () => this.downloadSection('dxf'));

    this.canvas.addEventListener('mousemove', (e) => this.handleCanvasHover(e));
    this.canvas.addEventListener('mouseleave', () => {
      this.readoutEl.textContent = 'F(x,y,z): hover slice for value';
    });

    this.setSectionPresets([]);
  }

  public isOpened(): boolean {
    return this.isOpen;
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.rootEl.style.display = open ? 'block' : 'none';
    if (open) {
      this.recomputeBoundsForActivePlane();
      this.applyClipAndScheduleSlice(96);
    } else {
      this.viewer.setSectionPlane(false, this.activeOrigin, this.activeNormal, false);
    }
    this.onToggleStateChange?.(open);
  }

  public setSectionPresets(
    cdmlViews: Array<{
      id: string;
      origin: [number, number, number];
      normal: [number, number, number];
      hatch_spacing: number;
      hatch_angle: number;
      include_background: boolean;
    }>
  ): void {
    const builtins: SectionViewPreset[] = [
      { id: '__XY', label: 'XY Plane (Z cut)', origin: [0, 0, 0], normal: [0, 0, 1], hatchSpacing: 2.0, hatchAngle: 45, includeBackground: true },
      { id: '__XZ', label: 'XZ Plane (Y cut)', origin: [0, 0, 0], normal: [0, 1, 0], hatchSpacing: 2.0, hatchAngle: 45, includeBackground: true },
      { id: '__YZ', label: 'YZ Plane (X cut)', origin: [0, 0, 0], normal: [1, 0, 0], hatchSpacing: 2.0, hatchAngle: 45, includeBackground: true },
    ];
    const custom: SectionViewPreset[] = cdmlViews.map((v) => ({
      id: v.id,
      label: `<section-view> ${v.id}`,
      origin: v.origin,
      normal: v.normal,
      hatchSpacing: v.hatch_spacing,
      hatchAngle: v.hatch_angle,
      includeBackground: v.include_background,
    }));

    this.presets = [...custom, ...builtins];
    const prevId = this.presetSelect.value;
    this.presetSelect.innerHTML = '';
    for (const p of this.presets) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      this.presetSelect.appendChild(opt);
    }
    if (prevId && this.presets.some((p) => p.id === prevId)) {
      this.presetSelect.value = prevId;
    } else if (custom.length > 0) {
      this.presetSelect.value = custom[0].id;
    } else {
      this.presetSelect.value = '__XY';
    }
    this.selectPresetById(this.presetSelect.value);
  }

  public refreshForUpdatedModel(): void {
    if (!this.isOpen) return;
    this.recomputeBoundsForActivePlane();
    this.applyClipAndScheduleSlice(96);
  }

  private selectPresetById(id: string): void {
    const preset = this.presets.find((p) => p.id === id) ?? this.presets[0];
    if (!preset) return;
    this.normalSign = 1;
    this.baseNormal.set(preset.normal[0], preset.normal[1], preset.normal[2]).normalize();
    this.activeNormal.copy(this.baseNormal);
    this.activeOrigin.set(preset.origin[0], preset.origin[1], preset.origin[2]);
    this.hatchSpacing = preset.hatchSpacing;
    this.hatchAngle = preset.hatchAngle;
    this.includeBg = preset.includeBackground;
    this.recomputeBoundsForActivePlane();
    if (this.isOpen) {
      this.applyClipAndScheduleSlice(96);
    }
  }

  private recomputeBoundsForActivePlane(): void {
    const bbox = this.viewer.getActiveMeshBBox();
    if (!bbox) {
      this.minOffset = -50;
      this.maxOffset = 50;
      this.halfU = 30;
      this.halfV = 30;
    } else {
      const corners = [
        new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.min.z),
        new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.min.z),
        new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.min.z),
        new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.min.z),
        new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.max.z),
        new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.max.z),
        new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.max.z),
        new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.max.z),
      ];
      let mn = Infinity;
      let mx = -Infinity;
      for (const c of corners) {
        const d = c.dot(this.baseNormal);
        if (d < mn) mn = d;
        if (d > mx) mx = d;
      }
      const pad = Math.max(1.0, (mx - mn) * 0.08);
      this.minOffset = mn - pad;
      this.maxOffset = mx + pad;

      const size = new THREE.Vector3();
      bbox.getSize(size);
      const maxSpan = Math.max(8, size.length() * 0.65);
      this.halfU = maxSpan;
      this.halfV = maxSpan;

      // Default offset to midpoint if outside range (e.g. brand-new axis cut)
      const currentOff = this.activeOrigin.dot(this.baseNormal);
      if (currentOff < this.minOffset || currentOff > this.maxOffset) {
        const mid = 0.5 * (mn + mx);
        this.activeOrigin.copy(this.baseNormal).multiplyScalar(mid);
      }
    }

    const currOff = this.activeOrigin.dot(this.baseNormal);
    this.offsetSlider.min = this.minOffset.toFixed(2);
    this.offsetSlider.max = this.maxOffset.toFixed(2);
    this.offsetSlider.step = Math.max(0.05, (this.maxOffset - this.minOffset) / 160).toFixed(3);
    this.offsetSlider.value = currOff.toFixed(2);
    this.offsetLabel.textContent = `${currOff.toFixed(1)} mm`;
  }

  private applyClipAndScheduleSlice(gridRes: number): void {
    if (this.isOpen) {
      this.viewer.setSectionPlane(this.clipCheckbox.checked, this.activeOrigin, this.activeNormal, true);
    }
    if (this.sliceTimer !== null) window.clearTimeout(this.sliceTimer);
    this.sliceTimer = window.setTimeout(() => {
      this.evaluateAndDrawSlice(gridRes);
    }, gridRes < 96 ? 16 : 30);
  }

  private async evaluateAndDrawSlice(gridRes: number): Promise<void> {
    if (!this.isOpen) return;
    const grid = await this.bridge.evalCDMLSdfSlice({
      origin: [this.activeOrigin.x, this.activeOrigin.y, this.activeOrigin.z],
      normal: [this.activeNormal.x, this.activeNormal.y, this.activeNormal.z],
      halfU: this.halfU,
      halfV: this.halfV,
      gridRes,
    });
    if (!this.isOpen || grid.length < 20) return;
    this.lastGrid = grid;
    this.drawContourGrid(grid);
  }

  private drawContourGrid(grid: Float32Array): void {
    const res = Math.round(grid[0]);
    const maxAbs = Math.max(1e-4, grid[3]);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx || res < 4) return;

    // 1. Render signed field heatmap into offscreen res x res ImageData, then blit crisp
    const img = ctx.createImageData(res, res);
    for (let iy = 0; iy < res; iy++) {
      const dstY = res - 1 - iy; // +V points UP on canvas
      for (let ix = 0; ix < res; ix++) {
        const val = grid[4 + iy * res + ix];
        const off = (dstY * res + ix) * 4;
        if (val <= 0) {
          // Inside solid: rich teal -> cyan band near boundary
          const t = Math.min(1, Math.abs(val) / (maxAbs * 0.45 + 1e-6));
          img.data[off + 0] = Math.round(24 - 10 * t);
          img.data[off + 1] = Math.round(145 - 65 * t);
          img.data[off + 2] = Math.round(180 - 40 * t);
          img.data[off + 3] = 255;
        } else {
          // Exterior: slate-cream fading warm amber near surface
          const t = Math.min(1, val / (maxAbs * 0.65 + 1e-6));
          img.data[off + 0] = Math.round(248 - 18 * t);
          img.data[off + 1] = Math.round(235 - 55 * t);
          img.data[off + 2] = Math.round(210 - 95 * t);
          img.data[off + 3] = 255;
        }
      }
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = res;
    offscreen.height = res;
    const octx = offscreen.getContext('2d');
    if (octx) {
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offscreen, 0, 0, w, h);
    }

    // 2. Marching-squares iso-contour rings & bold F=0 boundary
    const stepLevel = Math.max(0.5, maxAbs * 0.16);
    const levels: Array<{ iso: number; color: string; lineWidth: number }> = [
      { iso: -stepLevel * 2, color: 'rgba(255,255,255,0.22)', lineWidth: 0.7 },
      { iso: -stepLevel, color: 'rgba(255,255,255,0.32)', lineWidth: 0.8 },
      { iso: stepLevel, color: 'rgba(9,9,11,0.24)', lineWidth: 0.8 },
      { iso: stepLevel * 2, color: 'rgba(9,9,11,0.18)', lineWidth: 0.7 },
      { iso: 0.0, color: '#09090b', lineWidth: 2.0 },
    ];

    const sx = w / (res - 1);
    const sy = h / (res - 1);

    for (const lv of levels) {
      ctx.beginPath();
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = lv.lineWidth;

      for (let iy = 0; iy < res - 1; iy++) {
        for (let ix = 0; ix < res - 1; ix++) {
          const v00 = grid[4 + iy * res + ix] - lv.iso;
          const v10 = grid[4 + iy * res + (ix + 1)] - lv.iso;
          const v11 = grid[4 + (iy + 1) * res + (ix + 1)] - lv.iso;
          const v01 = grid[4 + (iy + 1) * res + ix] - lv.iso;

          const b0 = v00 <= 0 ? 1 : 0;
          const b1 = v10 <= 0 ? 2 : 0;
          const b2 = v11 <= 0 ? 4 : 0;
          const b3 = v01 <= 0 ? 8 : 0;
          const code = b0 | b1 | b2 | b3;
          if (code === 0 || code === 15) continue;

          const interp = (a: number, b: number) => {
            const denom = a - b;
            return Math.abs(denom) > 1e-12 ? Math.max(0, Math.min(1, a / denom)) : 0.5;
          };

          const pts: Array<[number, number]> = [];
          if ((b0 !== 0) !== (b1 !== 0)) pts.push([(ix + interp(v00, v10)) * sx, h - iy * sy]);
          if ((b1 !== 0) !== (b2 !== 0)) pts.push([(ix + 1) * sx, h - (iy + interp(v10, v11)) * sy]);
          if ((b2 !== 0) !== (b3 !== 0)) pts.push([(ix + 1 - interp(v11, v01)) * sx, h - (iy + 1) * sy]);
          if ((b3 !== 0) !== (b0 !== 0)) pts.push([ix * sx, h - (iy + 1 - interp(v01, v00)) * sy]);

          if (pts.length >= 2) {
            ctx.moveTo(pts[0][0], pts[0][1]);
            ctx.lineTo(pts[1][0], pts[1][1]);
            if (pts.length === 4) {
              ctx.moveTo(pts[2][0], pts[2][1]);
              ctx.lineTo(pts[3][0], pts[3][1]);
            }
          }
        }
      }
      ctx.stroke();
    }
  }

  private handleCanvasHover(e: MouseEvent): void {
    const grid = this.lastGrid;
    if (!grid || grid.length < 20) return;
    const rect = this.canvas.getBoundingClientRect();
    const uNorm = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const vNorm = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / Math.max(1, rect.height)));

    const res = Math.round(grid[0]);
    const hu = grid[1];
    const hv = grid[2];
    const ix = Math.min(res - 1, Math.max(0, Math.round(uNorm * (res - 1))));
    const iy = Math.min(res - 1, Math.max(0, Math.round(vNorm * (res - 1))));
    const val = grid[4 + iy * res + ix];
    const u = (uNorm * 2 - 1) * hu;
    const v = (vNorm * 2 - 1) * hv;
    this.readoutEl.textContent = `u=${u.toFixed(1)} v=${v.toFixed(1)} mm | F=${val.toFixed(3)}`;
  }

  private async downloadSection(format: 'svg' | 'dxf'): Promise<void> {
    const text = await this.bridge.exportCDMLSectionVector({
      format,
      origin: [this.activeOrigin.x, this.activeOrigin.y, this.activeOrigin.z],
      normal: [this.activeNormal.x, this.activeNormal.y, this.activeNormal.z],
      hatchSpacing: this.hatchSpacing,
      hatchAngle: this.hatchAngle,
      background: this.includeBg,
    });
    if (!text) return;
    const mime = format === 'svg' ? 'image/svg+xml' : 'application/dxf';
    this.onTriggerDownload(`opencad-section.${format}`, text, mime);
  }
}
