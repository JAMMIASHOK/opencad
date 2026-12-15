import { CadViewer } from '../renderer/viewer';
import { CadWorkerBridge } from '../worker/worker_bridge';

export type CaptureFormat = 'png' | 'svg' | 'dxf';
export type CaptureView = 'current' | 'iso' | 'front' | 'top' | 'right';

export interface CaptureOptionsState {
  format: CaptureFormat;
  view: CaptureView;
  partEdges: boolean;
  silhouettes: boolean;
  hidden: boolean;
  centerlines: boolean;
  shaded: boolean;
}

const EDGE_BOUNDARY = 0x01;
const EDGE_CREASE = 0x02;
const EDGE_BREP = 0x04;
const EDGE_SILHOUETTE = 0x08;
const EDGE_CENTERLINE = 0x10;

export class CaptureModal {
  private viewer: CadViewer;
  private bridge: CadWorkerBridge;
  private onDownload: (content: string | Uint8Array, filename: string, mime: string) => void;

  private backdropEl: HTMLDivElement;
  private modalEl: HTMLDivElement;
  private previewStageEl: HTMLDivElement;
  private statusEl: HTMLDivElement;
  private copySvgBtn: HTMLButtonElement;
  private downloadBtn: HTMLButtonElement;
  private shadedWrapEl: HTMLLabelElement;

  private isOpen = false;
  private previewTimer: number | null = null;
  private previewSeq = 0;
  private activeObjectUrl: string | null = null;
  private cachedSvgText = '';
  private cachedDxfText = '';

  private state: CaptureOptionsState = {
    format: 'png',
    view: 'current',
    partEdges: true,
    silhouettes: true,
    hidden: true,
    centerlines: true,
    shaded: true,
  };

  constructor(options: {
    viewer: CadViewer;
    bridge: CadWorkerBridge;
    onDownload: (content: string | Uint8Array, filename: string, mime: string) => void;
  }) {
    this.viewer = options.viewer;
    this.bridge = options.bridge;
    this.onDownload = options.onDownload;

    this.backdropEl = document.createElement('div');
    this.backdropEl.id = 'capture-modal-backdrop';
    this.backdropEl.className = 'capture-modal-backdrop';
    this.backdropEl.setAttribute('data-testid', 'capture-modal-backdrop');

    this.modalEl = document.createElement('div');
    this.modalEl.id = 'capture-modal';
    this.modalEl.className = 'capture-modal';
    this.modalEl.setAttribute('data-testid', 'capture-modal');
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', 'Capture and Technical Export');

    this.modalEl.innerHTML = `
      <div class="capture-modal-header">
        <span class="capture-modal-title">Capture &amp; Technical Drawing</span>
        <button id="cap-close-btn" class="panel-close-btn" type="button" aria-label="Close Capture Modal">&#x2715;</button>
      </div>
      <div class="capture-body-grid">
        <div class="capture-preview-stage" id="cap-preview-stage" data-testid="capture-preview-stage">
          <span class="capture-preview-badge">Preview</span>
        </div>
        <div class="capture-controls-col">
          <div>
            <div class="capture-field-label">Format</div>
            <div class="capture-chip-row" data-group="format">
              <button type="button" class="studio-chip active" data-fmt="png">PNG</button>
              <button type="button" class="studio-chip" data-fmt="svg">SVG</button>
              <button type="button" class="studio-chip" data-fmt="dxf">DXF</button>
            </div>
          </div>
          <div>
            <div class="capture-field-label">View (Z-Up)</div>
            <div class="capture-chip-row" data-group="view">
              <button type="button" class="studio-chip active" data-view="current">Current</button>
              <button type="button" class="studio-chip" data-view="iso">Iso</button>
              <button type="button" class="studio-chip" data-view="front">Front</button>
              <button type="button" class="studio-chip" data-view="top">Top</button>
              <button type="button" class="studio-chip" data-view="right">Right</button>
            </div>
          </div>
          <div>
            <div class="capture-field-label">Edge &amp; Shading Features</div>
            <div class="capture-checks-grid">
              <label class="studio-checkbox-label"><input type="checkbox" id="cap-part-edges" checked /> Part Edges</label>
              <label class="studio-checkbox-label"><input type="checkbox" id="cap-silhouettes" checked /> Silhouettes</label>
              <label class="studio-checkbox-label"><input type="checkbox" id="cap-hidden" checked /> Hidden Dashed</label>
              <label class="studio-checkbox-label"><input type="checkbox" id="cap-centerlines" checked /> Centerlines</label>
              <label class="studio-checkbox-label" id="cap-shaded-wrap"><input type="checkbox" id="cap-shaded" checked /> Shaded Fill</label>
            </div>
          </div>
          <div id="cap-status-line" class="section-sdf-readout">Ready</div>
          <div class="capture-action-row" style="margin-top:auto;">
            <button type="button" id="cap-copy-svg" class="lil-action-btn" style="display:none;">Copy SVG</button>
            <button type="button" id="cap-download-btn" class="lil-action-btn capture-primary-btn" data-testid="cap-download-btn">Download PNG</button>
          </div>
        </div>
      </div>
    `;

    this.backdropEl.appendChild(this.modalEl);
    document.body.appendChild(this.backdropEl);

    this.previewStageEl = this.modalEl.querySelector('#cap-preview-stage') as HTMLDivElement;
    this.statusEl = this.modalEl.querySelector('#cap-status-line') as HTMLDivElement;
    this.copySvgBtn = this.modalEl.querySelector('#cap-copy-svg') as HTMLButtonElement;
    this.downloadBtn = this.modalEl.querySelector('#cap-download-btn') as HTMLButtonElement;
    this.shadedWrapEl = this.modalEl.querySelector('#cap-shaded-wrap') as HTMLLabelElement;

    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });
    this.modalEl.querySelector('#cap-close-btn')?.addEventListener('click', () => this.close());
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && e.key === 'Escape') this.close();
    });

    this.modalEl.querySelectorAll('[data-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fmt = btn.getAttribute('data-fmt') as CaptureFormat;
        if (fmt) this.setFormat(fmt);
      });
    });

    this.modalEl.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-view') as CaptureView;
        if (v) this.setView(v);
      });
    });

    const bindCheck = (id: string, key: keyof CaptureOptionsState) => {
      const el = this.modalEl.querySelector(id) as HTMLInputElement | null;
      el?.addEventListener('change', () => {
        (this.state[key] as boolean) = el.checked;
        this.schedulePreview();
      });
    };
    bindCheck('#cap-part-edges', 'partEdges');
    bindCheck('#cap-silhouettes', 'silhouettes');
    bindCheck('#cap-hidden', 'hidden');
    bindCheck('#cap-centerlines', 'centerlines');
    bindCheck('#cap-shaded', 'shaded');

    this.copySvgBtn.addEventListener('click', async () => {
      if (!this.cachedSvgText) return;
      try {
        await navigator.clipboard.writeText(this.cachedSvgText);
        this.statusEl.textContent = 'SVG copied to clipboard';
      } catch {
        this.statusEl.textContent = 'Clipboard unavailable';
      }
    });

    this.downloadBtn.addEventListener('click', () => {
      void this.handleDownload();
    });
  }

  public open(): void {
    this.isOpen = true;
    this.backdropEl.classList.add('open');
    this.syncUi();
    this.schedulePreview(true);
  }

  public close(): void {
    this.isOpen = false;
    this.backdropEl.classList.remove('open');
    this.revokePreviewUrl();
  }

  private setFormat(fmt: CaptureFormat): void {
    this.state.format = fmt;
    this.syncUi();
    this.schedulePreview(true);
  }

  private setView(view: CaptureView): void {
    this.state.view = view;
    this.syncUi();
    this.schedulePreview(true);
  }

  private syncUi(): void {
    this.modalEl.querySelectorAll('[data-fmt]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-fmt') === this.state.format);
    });
    this.modalEl.querySelectorAll('[data-view]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-view') === this.state.view);
    });
    this.shadedWrapEl.style.display = this.state.format === 'png' ? 'inline-flex' : 'none';
    this.copySvgBtn.style.display = this.state.format === 'svg' ? 'block' : 'none';
    this.downloadBtn.textContent = `Download ${this.state.format.toUpperCase()}`;
  }

  private buildEdgeMask(): number {
    let mask = 0;
    if (this.state.partEdges) mask |= EDGE_BOUNDARY | EDGE_CREASE | EDGE_BREP;
    if (this.state.silhouettes) mask |= EDGE_SILHOUETTE;
    if (this.state.centerlines) mask |= EDGE_CENTERLINE;
    // For SVG/DXF vector exports, guarantee at least silhouette or part edges if user unchecked all boxes
    if (mask === 0 && this.state.format !== 'png') {
      mask = EDGE_BOUNDARY | EDGE_CREASE | EDGE_BREP;
    }
    return mask;
  }

  private revokePreviewUrl(): void {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  private schedulePreview(immediate = false): void {
    if (!this.isOpen) return;
    if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => {
      this.previewTimer = null;
      void this.renderPreview();
    }, immediate ? 10 : 75);
  }

  private async renderPreview(): Promise<void> {
    if (!this.isOpen) return;
    const seq = ++this.previewSeq;
    const edgeMask = this.buildEdgeMask();
    const cameraBasis = this.state.view === 'current' ? this.viewer.getCameraBasis() : undefined;
    const viewPreset = this.state.view === 'current' ? 'iso' : this.state.view;

    this.statusEl.textContent = `Rendering ${this.state.format.toUpperCase()} preview…`;

    if (this.state.format === 'png') {
      const pngBytes = await this.bridge.renderCDMLImage({
        format: 'png',
        viewPreset,
        cameraBasis,
        width: 720,
        height: 540,
        edgeMask,
        hidden: this.state.hidden,
        shaded: this.state.shaded,
        centerlines: this.state.centerlines,
      });
      if (seq !== this.previewSeq || !this.isOpen) return;
      this.revokePreviewUrl();
      if (pngBytes.byteLength > 0) {
        const blob = new Blob([pngBytes.buffer as ArrayBuffer], { type: 'image/png' });
        this.activeObjectUrl = URL.createObjectURL(blob);
        this.previewStageEl.innerHTML = `<span class="capture-preview-badge">PNG · ${this.state.view.toUpperCase()}</span>`;
        const img = document.createElement('img');
        img.src = this.activeObjectUrl;
        img.alt = 'OpenCAD PNG Capture Preview';
        this.previewStageEl.appendChild(img);
        this.statusEl.textContent = `${(pngBytes.byteLength / 1024).toFixed(1)} KB raster ready`;
      } else {
        this.previewStageEl.innerHTML = '<span class="capture-preview-badge">No mesh active</span>';
        this.statusEl.textContent = 'Empty mesh';
      }
      return;
    }

    const svgStr = await this.bridge.exportCDMLSvg(viewPreset, edgeMask, this.state.hidden, cameraBasis);
    if (seq !== this.previewSeq || !this.isOpen) return;
    this.cachedSvgText = svgStr;

    if (this.state.format === 'dxf') {
      const dxfStr = await this.bridge.exportCDMLDxf(viewPreset, edgeMask, this.state.hidden, cameraBasis);
      if (seq !== this.previewSeq || !this.isOpen) return;
      this.cachedDxfText = dxfStr;
      this.statusEl.textContent = `${(dxfStr.length / 1024).toFixed(1)} KB DXF R12 ready`;
    } else {
      this.statusEl.textContent = `${(svgStr.length / 1024).toFixed(1)} KB vector SVG ready`;
    }

    const label = this.state.format === 'dxf' ? 'DXF R12 Preview' : 'SVG Vector';
    this.previewStageEl.innerHTML = `<span class="capture-preview-badge">${label} · ${this.state.view.toUpperCase()}</span>`;
    if (svgStr.trim().startsWith('<')) {
      const doc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
      const svgEl = doc.documentElement;
      if (svgEl && svgEl.tagName.toLowerCase() === 'svg') {
        svgEl.removeAttribute('width');
        svgEl.removeAttribute('height');
        this.previewStageEl.appendChild(document.importNode(svgEl, true));
      }
    }
  }

  private async handleDownload(): Promise<void> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const viewPreset = this.state.view === 'current' ? 'iso' : this.state.view;
    const cameraBasis = this.state.view === 'current' ? this.viewer.getCameraBasis() : undefined;
    const edgeMask = this.buildEdgeMask();

    if (this.state.format === 'png') {
      const bytes = await this.bridge.renderCDMLImage({
        format: 'png',
        viewPreset,
        cameraBasis,
        width: 1280,
        height: 960,
        edgeMask,
        hidden: this.state.hidden,
        shaded: this.state.shaded,
        centerlines: this.state.centerlines,
      });
      if (bytes.byteLength > 0) {
        this.onDownload(bytes, `opencad-${this.state.view}-${timestamp}.png`, 'image/png');
        this.statusEl.textContent = 'Downloaded PNG (1280×960)';
      }
      return;
    }

    if (this.state.format === 'svg') {
      const svg = this.cachedSvgText || (await this.bridge.exportCDMLSvg(viewPreset, edgeMask, this.state.hidden, cameraBasis));
      if (svg) {
        this.onDownload(svg, `opencad-${this.state.view}-${timestamp}.svg`, 'image/svg+xml');
        this.statusEl.textContent = 'Downloaded SVG';
      }
      return;
    }

    const dxf = this.cachedDxfText || (await this.bridge.exportCDMLDxf(viewPreset, edgeMask, this.state.hidden, cameraBasis));
    if (dxf) {
      this.onDownload(dxf, `opencad-${this.state.view}-${timestamp}.dxf`, 'application/dxf');
      this.statusEl.textContent = 'Downloaded DXF R12';
    }
  }
}
