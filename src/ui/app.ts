import { BENCH_APPS, type BenchAppId } from 'brutalbench/apps';
import {
  type BenchAsset,
  type StudioBusController,
  createStudioBusController,
} from 'brutalbench/bus';
import { cancelReservedStudioWindow, reserveStudioWindow } from 'brutalbench/handoff';
import { copyTextToClipboard, downloadBlob, downloadTextFile } from 'brutalbench/io';
import { getBenchBrandLockup } from 'brutalbench/mascots';
import {
  type BenchPaletteId,
  getAllBenchPalettes,
  getBenchPalette,
  removeCustomBenchPalette,
  subscribeBenchPalettes,
} from 'brutalbench/palettes';
import { type BenchCommand, type BenchCommandRegistry, pushBenchEscape } from 'brutalbench/commands';
import { installBenchCommands } from 'brutalbench/palette';
import { isEditableTarget } from 'brutalbench/shortcuts';
import { mountBrandSwitcher } from 'brutalbench/switcher';
import { getBenchTheme, initBenchTheme, setBenchTheme } from 'brutalbench/theme';
import { attachDropzoneScrim, showBenchToast } from 'brutalbench/toast';
import {
  type BenchTransferTrayHandle,
  createBenchSendToMenu,
  mountBenchTransferTray,
} from 'brutalbench/tray';
import { createViewportController, type ViewportController } from 'brutalbench/viewport';
import {
  createDefaultDocument,
  createDefaultDrafts,
  GEOMETER_PRESETS,
  shuffleActiveGenerator,
} from '../engine/presets';
import { normalizeGeometerDoc } from '../engine/docCodec';
import { embedFontsInSvg } from '../engine/exportSvg';
import { GLYPH_MODE_DEFAULTS } from '../engine/generators/glyph';
import { buildGeometerPack } from '../engine/pack';
import { SeedSheet } from './seedSheet';
import { buildGeometerSvg, BuiltSvgResult, renderSvgToPngBlob } from '../engine/renderer';
import {
  ASPECT_SPECS,
  AspectPresetId,
  GENERATOR_LIST,
  GeneratorId,
  GeometerDocument,
  GlyphParams,
  PlateFrameStyle,
} from '../types';

type AccordionId = 'generator' | 'palette' | 'plate' | 'recipe';

interface NumSliderSpec {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  hardMin?: number;
  hardMax?: number;
  decimals?: number;
  unit?: string;
}

const DRAFT_STORAGE_KEY = 'geometer-draft-v1';
const MAX_HISTORY = 60;

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(v: number, dec: number): string {
  return dec > 0 ? v.toFixed(dec) : String(Math.round(v));
}

function isDarkHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
}

function cloneDoc(doc: GeometerDocument): GeometerDocument {
  return JSON.parse(JSON.stringify(doc)) as GeometerDocument;
}

function renderSliderHtml(cfg: NumSliderSpec): string {
  const dec = cfg.decimals ?? 0;
  const clamped = Math.max(cfg.min, Math.min(cfg.max, cfg.value));
  const unitHtml = cfg.unit ? `<span class="num-unit">${esc(cfg.unit)}</span>` : '';
  return `
    <div class="param-row">
      <div class="param-top">
        <span>${esc(cfg.label)}</span>
        <label class="num-pill" title="Click to type an exact value">
          <input
            type="number"
            class="num-input"
            id="num-${cfg.id}"
            min="${cfg.hardMin ?? cfg.min}"
            max="${cfg.hardMax ?? cfg.max}"
            step="${cfg.step}"
            value="${fmtNum(cfg.value, dec)}"
          />${unitHtml}
        </label>
      </div>
      <input
        type="range"
        id="rng-${cfg.id}"
        min="${cfg.min}"
        max="${cfg.max}"
        step="${cfg.step}"
        value="${clamped}"
      />
    </div>`;
}

function bindSlider(
  root: HTMLElement,
  cfg: Omit<NumSliderSpec, 'label' | 'value'>,
  onLive: (val: number) => void,
  onCommit: () => void
): void {
  const rng = root.querySelector<HTMLInputElement>(`#rng-${cfg.id}`);
  const num = root.querySelector<HTMLInputElement>(`#num-${cfg.id}`);
  if (!rng || !num) return;

  const dec = cfg.decimals ?? 0;
  const hardMin = cfg.hardMin ?? cfg.min;
  const hardMax = cfg.hardMax ?? cfg.max;
  let lastValid = Number(num.value);
  let dirty = false;

  const clampHard = (v: number) => Math.max(hardMin, Math.min(hardMax, v));
  const clampRange = (v: number) => Math.max(cfg.min, Math.min(cfg.max, v));

  rng.addEventListener('input', () => {
    const v = Number(rng.value);
    if (!Number.isFinite(v)) return;
    lastValid = v;
    dirty = true;
    num.value = fmtNum(v, dec);
    onLive(v);
  });

  rng.addEventListener('change', () => {
    if (dirty) {
      dirty = false;
      onCommit();
    }
  });

  num.addEventListener('focus', () => {
    lastValid = Number(num.value);
    num.select();
  });

  num.addEventListener('input', () => {
    const raw = num.value.trim();
    if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = clampHard(parsed);
    lastValid = clamped;
    dirty = true;
    rng.value = String(clampRange(clamped));
    onLive(clamped);
  });

  num.addEventListener('blur', () => {
    const parsed = Number(num.value.trim());
    const finalVal = Number.isFinite(parsed) ? clampHard(parsed) : lastValid;
    num.value = fmtNum(finalVal, dec);
    rng.value = String(clampRange(finalVal));
    if (dirty || finalVal !== lastValid) {
      dirty = false;
      lastValid = finalVal;
      onLive(finalVal);
      onCommit();
    }
  });

  num.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      num.blur();
    }
  });
}

function renderToggleHtml(id: string, label: string, checked: boolean): string {
  return `
    <label class="toggle-row">
      <span>${esc(label)}</span>
      <input type="checkbox" id="chk-${id}" ${checked ? 'checked' : ''}/>
    </label>`;
}

export class GeometerApp {
  private root: HTMLElement;
  private doc: GeometerDocument;
  private lastBuild: BuiltSvgResult;
  private busController!: StudioBusController;
  private trayHandle: BenchTransferTrayHandle | null = null;
  private refUnderlay: {
    url: string;
    label: string;
    visible: boolean;
    opacity: number;
    /** ground setting before the underlay switched it to alpha, restored on clear */
    prevTransparentGround: boolean;
  } | null = null;
  private pngScale: 1 | 2 | 4 = 2;

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private openSections: Record<AccordionId, boolean> = {
    generator: true,
    palette: true,
    plate: false,
    recipe: false,
  };

  private viewport: ViewportController | null = null;
  private sheet: SeedSheet | null = null;
  private sheetBtn!: HTMLButtonElement;
  /** Removes the sheet's entry from the suite escape stack (Esc closes the topmost overlay). */
  private releaseSheetEscape: (() => void) | null = null;
  private stageEl!: HTMLElement;
  private surfaceEl!: HTMLElement;
  private svgHostEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private tabsEl!: HTMLElement;
  private seedInputEl!: HTMLInputElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private alphaBtn!: HTMLButtonElement;
  private themeBtn!: HTMLButtonElement;
  private pngScaleBtn!: HTMLButtonElement;
  private zoomLabelEl!: HTMLButtonElement;
  private statusLeftEl!: HTMLElement;
  private statusRightEl!: HTMLElement;
  private recipeFileInput!: HTMLInputElement;
  private spacePressed = false;

  constructor(mount: HTMLElement) {
    this.root = mount;
    this.doc = this.loadSavedDraft() ?? createDefaultDocument('globe');
    this.lastBuild = buildGeometerSvg(this.doc);

    this.buildShell();
    this.initThemeSync();
    this.initViewport();
    this.initCanvasInteraction();
    this.bindGlobalEvents();
    this.pushHistorySnapshot();
    this.renderAll();

    subscribeBenchPalettes(() => {
      this.renderAll();
    });
    void this.initBenchHandoff();

    // Fit artboard after initial layout pass
    requestAnimationFrame(() => this.viewport?.fit());
  }

  private loadSavedDraft(): GeometerDocument | null {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? normalizeGeometerDoc(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  private persistDraft(): void {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(this.doc));
    } catch {
      // Ignore storage quota / private browsing limits
    }
  }

  private pushHistorySnapshot(): void {
    const snap = JSON.stringify(this.doc);
    if (this.undoStack[this.undoStack.length - 1] === snap) return;
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    this.syncHistoryButtons();
    this.persistDraft();
  }

  private undo(): void {
    if (this.undoStack.length <= 1) return;
    const current = this.undoStack.pop();
    if (current) this.redoStack.push(current);
    const prev = this.undoStack[this.undoStack.length - 1];
    if (!prev) return;
    this.doc = JSON.parse(prev) as GeometerDocument;
    this.persistDraft();
    this.renderAll();
    this.syncHistoryButtons();
    showBenchToast('UNDO', { durationMs: 1100 });
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(next);
    this.doc = JSON.parse(next) as GeometerDocument;
    this.persistDraft();
    this.renderAll();
    this.syncHistoryButtons();
    showBenchToast('REDO', { durationMs: 1100 });
  }

  private syncHistoryButtons(): void {
    if (this.undoBtn) this.undoBtn.disabled = this.undoStack.length <= 1;
    if (this.redoBtn) this.redoBtn.disabled = this.redoStack.length === 0;
  }

  private buildShell(): void {
    const brandLockup = getBenchBrandLockup('geometer');
    this.root.innerHTML = `
      <div class="geo-shell">
        <header class="geo-topbar">
          <div class="brand" id="geo-brand">
            ${brandLockup?.mascot ?? ''}
            ${brandLockup?.wordmark ?? ''}
          </div>
          <nav class="geo-tabs" id="geo-tabs" role="tablist" aria-label="Vector Generators"></nav>
          <div class="geo-export-bar">
            <button type="button" class="top-btn" id="btn-copy-svg" title="Copy clean SVG markup">COPY SVG</button>
            <button type="button" class="top-btn cta" id="btn-export-svg" title="Download self-contained SVG">↓ SVG</button>
            <div class="png-group">
              <button type="button" class="top-btn" id="btn-export-png" title="Download raster PNG">PNG</button>
              <button type="button" class="top-btn png-scale-btn" id="btn-png-scale" title="Cycle PNG scale (1× / 2× / 4×)">2×</button>
            </div>
          </div>
        </header>

        <div class="geo-body">
          <main class="geo-stage-col">
            <div class="geo-toolbar">
              <div class="geo-toolbar-group">
                <button type="button" class="tb-btn" id="btn-undo" title="Undo (Ctrl+Z)">↶</button>
                <button type="button" class="tb-btn" id="btn-redo" title="Redo (Ctrl+Shift+Z)">↷</button>
                <div class="seed-chip" title="Deterministic PRNG seed">
                  <span>SEED</span>
                  <input type="text" id="inp-seed" maxlength="16" spellcheck="false" />
                </div>
                <button type="button" class="tb-btn" id="btn-shuffle" title="Shuffle active generator (R)">SHUFFLE [R]</button>
                <button type="button" class="tb-btn" id="btn-sheet" title="Seed sheet: a grid of variants to pick from (S)" aria-pressed="false">SHEET [S]</button>
                <button type="button" class="tb-btn" id="btn-reset" title="Reset active generator defaults">↺ RESET</button>
              </div>
              <div class="geo-toolbar-group">
                <button type="button" class="tb-btn" id="btn-alpha-quick" title="Toggle transparent alpha ground (for TESSELATOR plates)">ALPHA</button>
                <span id="geo-sendto-slot"></span>
                <button type="button" class="tb-btn" id="btn-theme" title="Toggle Darkroom / Paper Light">☾</button>
              </div>
            </div>

            <div class="geo-viewport" id="geo-viewport">
              <div class="geo-surface" id="geo-surface" style="position:relative">
                <img id="geo-ref-underlay" alt="" style="display:none;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;z-index:0" />
                <div class="geo-svg-host" id="geo-svg-host" style="position:relative;z-index:1"></div>
              </div>
              <div class="geo-zoom-hud">
                <button type="button" class="geo-zoom-btn" id="btn-zoom-out" title="Zoom out">−</button>
                <button type="button" class="geo-zoom-btn" id="btn-zoom-fit" title="Fit to stage (0)">100%</button>
                <button type="button" class="geo-zoom-btn" id="btn-zoom-in" title="Zoom in">+</button>
              </div>
            </div>

            <footer class="geo-status-bar">
              <span id="status-left"></span>
              <span id="status-right"></span>
            </footer>
          </main>

          <aside class="geo-inspector" id="geo-inspector" aria-label="Parameters"></aside>
        </div>

        <input type="file" id="inp-recipe-file" accept=".json,application/json" style="display:none" />
      </div>
    `;

    const brandEl = this.root.querySelector<HTMLElement>('#geo-brand');
    if (brandEl) {
      mountBrandSwitcher(brandEl, { currentApp: 'geometer' });
    }
    const sendToSlot = this.root.querySelector<HTMLElement>('#geo-sendto-slot');
    if (sendToSlot) {
      sendToSlot.replaceWith(
        createBenchSendToMenu({
          currentApp: 'geometer',
          kind: 'plate-image',
          label: 'SEND TO ▾',
          buttonClassName: 'tb-btn handoff',
          onSelectTarget: (targetApp) => void this.pushToSibling(targetApp),
        })
      );
    }

    this.tabsEl = this.root.querySelector('#geo-tabs')!;
    this.stageEl = this.root.querySelector('#geo-viewport')!;
    this.surfaceEl = this.root.querySelector('#geo-surface')!;
    this.svgHostEl = this.root.querySelector('#geo-svg-host')!;
    this.inspectorEl = this.root.querySelector('#geo-inspector')!;
    this.seedInputEl = this.root.querySelector('#inp-seed')!;
    this.undoBtn = this.root.querySelector('#btn-undo')!;
    this.redoBtn = this.root.querySelector('#btn-redo')!;
    this.alphaBtn = this.root.querySelector('#btn-alpha-quick')!;
    this.themeBtn = this.root.querySelector('#btn-theme')!;
    this.pngScaleBtn = this.root.querySelector('#btn-png-scale')!;
    this.zoomLabelEl = this.root.querySelector('#btn-zoom-fit')!;
    this.statusLeftEl = this.root.querySelector('#status-left')!;
    this.statusRightEl = this.root.querySelector('#status-right')!;
    this.recipeFileInput = this.root.querySelector('#inp-recipe-file')!;

    this.renderTabs();

    this.undoBtn.addEventListener('click', () => this.undo());
    this.redoBtn.addEventListener('click', () => this.redo());

    this.seedInputEl.addEventListener('change', () => {
      const next = this.seedInputEl.value.trim().toUpperCase() || 'GEO-001';
      this.doc.seed = next;
      this.seedInputEl.value = next;
      this.renderSvgOnly();
      this.pushHistorySnapshot();
    });

    this.root.querySelector('#btn-shuffle')!.addEventListener('click', () => this.handleShuffle());
    this.sheetBtn = this.root.querySelector('#btn-sheet')!;
    this.sheetBtn.addEventListener('click', () => this.sheet?.toggle(this.doc));
    this.sheet = new SeedSheet(this.stageEl, {
      onPick: (variant, { keepOpen }) => {
        this.doc = variant;
        if (!keepOpen) this.sheet?.setOpen(false);
        this.renderAll();
        this.pushHistorySnapshot();
        showBenchToast(`USING ${variant.seed}`, { tone: 'signal', durationMs: 1300 });
      },
      onExport: (docs, format) => this.exportPack(docs, format === 'svg-png'),
      onOpenChange: (open) => {
        this.releaseSheetEscape?.();
        this.releaseSheetEscape = open ? pushBenchEscape(() => this.sheet?.setOpen(false)) : null;
        this.sheetBtn.classList.toggle('active', open);
        this.sheetBtn.setAttribute('aria-pressed', String(open));
        this.renderStatusHint();
      },
    });
    this.root.querySelector('#btn-reset')!.addEventListener('click', () => this.handleResetActive());
    this.root.querySelector('#btn-copy-svg')!.addEventListener('click', () => void this.handleCopySvg());
    this.root.querySelector('#btn-export-svg')!.addEventListener('click', () => void this.handleDownloadSvg());
    this.root.querySelector('#btn-export-png')!.addEventListener('click', () => void this.handleDownloadPng());
    this.pngScaleBtn.addEventListener('click', () => {
      this.pngScale = this.pngScale === 1 ? 2 : this.pngScale === 2 ? 4 : 1;
      this.pngScaleBtn.textContent = `${this.pngScale}×`;
    });

    this.alphaBtn.addEventListener('click', () => {
      const currentlyAlpha = this.lastBuild.colors.paper === null;
      if (currentlyAlpha) {
        this.doc.transparentGround = false;
        if (!this.doc.useCustomColors && getBenchPalette(this.doc.paletteId).bg === null) {
          this.doc.paletteId = this.doc.paletteId === 'alpha-white' ? 'noir-chalk' : 'paper-ink';
        }
      } else {
        this.doc.transparentGround = true;
      }
      this.renderAll();
      this.pushHistorySnapshot();
      showBenchToast(
        this.lastBuild.colors.paper === null ? 'ALPHA GROUND: ON' : 'ALPHA GROUND: OFF',
        { tone: 'signal', durationMs: 1300 }
      );
    });

    this.root.querySelector('#btn-zoom-out')!.addEventListener('click', () => this.viewport?.zoomBy(0.84));
    this.root.querySelector('#btn-zoom-in')!.addEventListener('click', () => this.viewport?.zoomBy(1.18));
    this.zoomLabelEl.addEventListener('click', () => this.viewport?.fit());

    this.recipeFileInput.addEventListener('change', () => {
      const file = this.recipeFileInput.files?.[0];
      if (file) void this.importRecipeFile(file);
      this.recipeFileInput.value = '';
    });
  }

  private initThemeSync(): void {
    const syncIcon = (theme: 'dark' | 'light') => {
      this.themeBtn.textContent = theme === 'light' ? '☀' : '☾';
    };
    initBenchTheme(syncIcon);
    this.themeBtn.addEventListener('click', () => {
      const next = getBenchTheme() === 'light' ? 'dark' : 'light';
      setBenchTheme(next, true);
      syncIcon(next);
    });
  }

  private initViewport(): void {
    this.viewport = createViewportController({
      stageEl: this.stageEl,
      surfaceEl: this.surfaceEl,
      getDocSize: () => ({ width: this.lastBuild.width, height: this.lastBuild.height }),
      onChange: (st) => {
        this.zoomLabelEl.textContent = `${Math.round(st.zoom * 100)}%`;
      },
      padding: 44,
    });
  }

  private syncSliderInPlace(id: string, value: number, decimals = 0): void {
    const rng = this.inspectorEl.querySelector<HTMLInputElement>(`#rng-${id}`);
    const num = this.inspectorEl.querySelector<HTMLInputElement>(`#num-${id}`);
    if (rng) {
      const min = Number(rng.min);
      const max = Number(rng.max);
      rng.value = String(Math.max(min, Math.min(max, value)));
    }
    if (num) {
      num.value = fmtNum(value, decimals);
    }
  }

  private getCanvasDragHint(): { mode: 'orbit' | 'point' | 'scrub' | 'none'; label: string } {
    const g = this.doc.activeGenerator;
    if (g === 'globe') {
      if (this.doc.params.globe.projection === 'interrupted') {
        return { mode: 'none', label: 'SPACE PAN' };
      }
      return { mode: 'orbit', label: 'DRAG TO ORBIT · SPACE PAN' };
    }
    if (g === 'tunnel') return { mode: 'point', label: 'DRAG VANISHING PT · SPACE PAN' };
    if (g === 'mesh') return { mode: 'orbit', label: 'DRAG TO ORBIT · SPACE PAN' };
    if (g === 'radar') return { mode: 'point', label: 'DRAG SWEEP / TARGET · SPACE PAN' };
    if (g === 'signal') return { mode: 'scrub', label: 'DRAG TO SCRUB PHASE · SPACE PAN' };
    if (g === 'vortex') return { mode: 'scrub', label: 'DRAG TO SCRUB TWIST · SPACE PAN' };
    if (g === 'trail') return { mode: 'orbit', label: 'DRAG TWIST / SPREAD · SPACE PAN' };
    if (g === 'glyph') return { mode: 'scrub', label: 'DRAG TO SCRUB ROTATION · SPACE PAN' };
    return { mode: 'none', label: '[R] SHUFFLE SIGIL · SPACE PAN' };
  }

  private initCanvasInteraction(): void {
    let activeDrag = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origA = 0;
    let origB = 0;

    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space' && !isEditableTarget(ev.target)) this.spacePressed = true;
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.code === 'Space') this.spacePressed = false;
    });

    const applyDirectPoint = (ev: PointerEvent) => {
      const rect = this.surfaceEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (ev.clientX - rect.left) / rect.width - 0.5;
      const ny = (ev.clientY - rect.top) / rect.height - 0.5;

      if (this.doc.activeGenerator === 'tunnel') {
        const vx = Math.round(Math.max(-0.42, Math.min(0.42, nx)) * 100) / 100;
        const vy = Math.round(Math.max(-0.42, Math.min(0.42, ny)) * 100) / 100;
        this.doc.params.tunnel.vanishX = vx;
        this.doc.params.tunnel.vanishY = vy;
        this.syncSliderInPlace('t-vx', vx, 2);
        this.syncSliderInPlace('t-vy', vy, 2);
      } else if (this.doc.activeGenerator === 'radar') {
        const p = this.doc.params.radar;
        const deg = Math.round((((Math.atan2(ny, nx) * 180) / Math.PI) + 90 + 360) % 360);
        p.sweepAngle = deg;
        this.syncSliderInPlace('r-angle', deg, 0);
        if (p.mode !== 'polar') {
          const dist = Math.round(Math.min(0.45, Math.hypot(nx, ny) * 1.15) * 100) / 100;
          p.offset = dist;
          this.syncSliderInPlace('r-offset', dist, 2);
        }
      }
      this.renderSvgOnly();
    };

    this.surfaceEl.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || this.spacePressed) return;
      const hint = this.getCanvasDragHint();
      if (hint.mode === 'none') return;

      ev.preventDefault();
      ev.stopPropagation();
      activeDrag = true;
      moved = false;
      startX = ev.clientX;
      startY = ev.clientY;
      this.surfaceEl.classList.add('is-dragging');
      this.surfaceEl.setPointerCapture(ev.pointerId);

      const g = this.doc.activeGenerator;
      if (g === 'globe') {
        origA = this.doc.params.globe.tiltY;
        origB = this.doc.params.globe.tiltX;
      } else if (g === 'mesh') {
        origA = this.doc.params.mesh.yaw;
        origB = this.doc.params.mesh.pitch;
      } else if (g === 'signal') {
        origA = this.doc.params.signal.phase;
      } else if (g === 'vortex') {
        origA = this.doc.params.vortex.twist;
      } else if (g === 'glyph') {
        origA = this.doc.params.glyph.twist;
      } else if (g === 'trail') {
        origA = this.doc.params.trail.twist;
        origB = this.doc.params.trail.spread;
      } else if (g === 'tunnel' || g === 'radar') {
        moved = true;
        applyDirectPoint(ev);
      }
    });

    this.surfaceEl.addEventListener('pointermove', (ev) => {
      if (!activeDrag) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved = true;

      const g = this.doc.activeGenerator;
      if (g === 'globe') {
        const p = this.doc.params.globe;
        p.tiltY = Math.round(Math.max(-180, Math.min(180, origA + dx * 0.45)));
        this.syncSliderInPlace('g-tilty', p.tiltY, 0);
        if (p.projection === 'orthographic' || p.projection === 'armillary') {
          p.tiltX = Math.round(Math.max(-75, Math.min(75, origB - dy * 0.35)));
          this.syncSliderInPlace('g-tiltx', p.tiltX, 0);
        }
        this.renderSvgOnly();
      } else if (g === 'mesh') {
        const p = this.doc.params.mesh;
        p.yaw = Math.round(Math.max(-180, Math.min(180, origA + dx * 0.45)));
        p.pitch = Math.round(Math.max(10, Math.min(80, origB + dy * 0.3)));
        this.syncSliderInPlace('m-yaw', p.yaw, 0);
        this.syncSliderInPlace('m-pitch', p.pitch, 0);
        this.renderSvgOnly();
      } else if (g === 'tunnel' || g === 'radar') {
        applyDirectPoint(ev);
      } else if (g === 'signal') {
        const next = Math.round((origA + dx * 0.65 + 720) % 360);
        this.doc.params.signal.phase = next;
        this.syncSliderInPlace('s-phase', next, 0);
        this.renderSvgOnly();
      } else if (g === 'vortex') {
        const next = Math.round(Math.max(-180, Math.min(180, origA + dx * 0.55)));
        this.doc.params.vortex.twist = next;
        this.syncSliderInPlace('v-twist', next, 0);
        this.renderSvgOnly();
      } else if (g === 'glyph') {
        const next = Math.round(Math.max(-180, Math.min(180, origA + dx * 0.5)) * 2) / 2;
        this.doc.params.glyph.twist = next;
        this.syncSliderInPlace('gl-twist', next, 1);
        this.renderSvgOnly();
      } else if (g === 'trail') {
        const p = this.doc.params.trail;
        p.twist = Math.round(Math.max(-360, Math.min(360, origA + dx * 0.75)));
        p.spread = Math.round(Math.max(0.15, Math.min(1.15, origB - dy * 0.0025)) * 100) / 100;
        this.syncSliderInPlace('tr-twist', p.twist, 0);
        this.syncSliderInPlace('tr-spread', p.spread, 2);
        this.renderSvgOnly();
      }
    });

    const endDrag = (ev: PointerEvent) => {
      if (!activeDrag) return;
      activeDrag = false;
      this.surfaceEl.classList.remove('is-dragging');
      if (this.surfaceEl.hasPointerCapture(ev.pointerId)) {
        this.surfaceEl.releasePointerCapture(ev.pointerId);
      }
      if (moved) {
        this.pushHistorySnapshot();
      }
    };

    this.surfaceEl.addEventListener('pointerup', endDrag);
    this.surfaceEl.addEventListener('pointercancel', endDrag);
  }

  private bindGlobalEvents(): void {
    const { registry } = installBenchCommands({
      currentApp: 'geometer',
      onThemeChange: () => {
        this.themeBtn.textContent = getBenchTheme() === 'light' ? '☀' : '☾';
      },
    });
    this.registerCommands(registry);

    attachDropzoneScrim(document.body, {
      title: 'DROP GEOMETER RECIPE (.JSON)',
      subtitle: 'Loads saved generator parameters, seed & palette',
      onFiles: (files) => {
        const file = Array.from(files).find((f) => f.name.toLowerCase().endsWith('.json'));
        if (file) {
          void this.importRecipeFile(file);
        } else {
          showBenchToast('DROP A .JSON RECIPE FILE', { tone: 'warn' });
        }
      },
    });
  }

  /** Every hotkey and toolbar action, so they all show up in the mod+K palette and ? legend. */
  private registerCommands(registry: BenchCommandRegistry): void {
    const cmds: BenchCommand[] = GENERATOR_LIST.map((g, i) => ({
      id: `geometer.gen.${g.id}`,
      label: `${g.code} ${g.label}`,
      group: 'GENERATOR',
      kbd: String(i + 1),
      aliases: [g.summary],
      run: () => this.switchGenerator(g.id),
    }));
    cmds.push(
      { id: 'geometer.shuffle', label: 'SHUFFLE GENERATOR', group: 'EDIT', kbd: 'r', aliases: ['random', 'reseed', 'reroll sheet'], run: () => this.handleShuffle() },
      { id: 'geometer.sheet', label: 'SEED SHEET', group: 'VIEW', kbd: 's', aliases: ['variants', 'grid', 'pack'], run: () => this.sheet?.toggle(this.doc) },
      { id: 'geometer.reset', label: 'RESET GENERATOR DEFAULTS', group: 'EDIT', run: () => this.handleResetActive() },
      { id: 'geometer.undo', label: 'UNDO', group: 'EDIT', kbd: 'mod+z', run: () => this.undo() },
      { id: 'geometer.redo', label: 'REDO', group: 'EDIT', kbd: 'mod+shift+z,mod+y', run: () => this.redo() },
      { id: 'geometer.view.fit', label: 'FIT TO STAGE', group: 'VIEW', kbd: '0', run: () => this.viewport?.fit() },
      { id: 'geometer.view.zoom-in', label: 'ZOOM IN', group: 'VIEW', run: () => this.viewport?.zoomBy(1.18) },
      { id: 'geometer.view.zoom-out', label: 'ZOOM OUT', group: 'VIEW', run: () => this.viewport?.zoomBy(0.84) },
      { id: 'geometer.alpha', label: 'TOGGLE ALPHA GROUND', group: 'COLOR', aliases: ['transparent'], run: () => this.alphaBtn.click() },
      { id: 'geometer.export.svg', label: 'DOWNLOAD SVG', group: 'OUTPUT', aliases: ['export', 'save'], run: () => this.handleDownloadSvg() },
      { id: 'geometer.export.png', label: 'DOWNLOAD PNG', group: 'OUTPUT', aliases: ['export', 'raster'], run: () => this.handleDownloadPng() },
      { id: 'geometer.export.copy', label: 'COPY SVG MARKUP', group: 'OUTPUT', aliases: ['clipboard'], run: () => this.handleCopySvg() },
      { id: 'geometer.recipe.save', label: 'SAVE RECIPE .JSON', group: 'OUTPUT', run: () => this.saveRecipe() },
      { id: 'geometer.recipe.load', label: 'LOAD RECIPE .JSON', group: 'OUTPUT', aliases: ['open', 'import'], run: () => this.recipeFileInput.click() }
    );
    for (const app of BENCH_APPS) {
      if (app.id === 'geometer') continue;
      cmds.push({
        id: `geometer.send.${app.id}`,
        label: `SEND PLATE TO ${app.name.toUpperCase()}`,
        group: 'SEND',
        aliases: ['handoff', 'bus'],
        run: () => this.pushToSibling(app.id),
      });
    }
    registry.register(cmds);
  }

  private renderTabs(): void {
    this.tabsEl.innerHTML = GENERATOR_LIST.map(
      (g) => `
        <button
          type="button"
          class="geo-tab ${g.id === this.doc.activeGenerator ? 'active' : ''}"
          data-gen="${g.id}"
          role="tab"
          aria-selected="${g.id === this.doc.activeGenerator}"
          title="${esc(g.summary)}"
        >
          <span class="geo-tab-num">${g.code}</span>
          <span>${g.label}</span>
        </button>`
    ).join('');

    this.tabsEl.querySelectorAll<HTMLButtonElement>('.geo-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.gen as GeneratorId;
        this.switchGenerator(id);
      });
    });
  }

  private switchGenerator(id: GeneratorId): void {
    if (this.doc.activeGenerator === id) return;
    this.doc.activeGenerator = id;
    this.renderAll();
    this.pushHistorySnapshot();
  }

  private handleShuffle(): void {
    // with the sheet up, R means "new batch", not "change the plate behind it"
    if (this.sheet?.isOpen()) {
      this.sheet.reroll();
      return;
    }
    shuffleActiveGenerator(this.doc);
    this.renderAll();
    this.pushHistorySnapshot();
    showBenchToast(`SHUFFLED ${this.doc.activeGenerator.toUpperCase()} · ${this.doc.seed}`, {
      tone: 'signal',
      durationMs: 1400,
    });
  }

  private handleResetActive(): void {
    const defaults = createDefaultDrafts();
    const id = this.doc.activeGenerator;
    (this.doc.params as unknown as Record<string, unknown>)[id] = defaults[id];
    this.renderAll();
    this.pushHistorySnapshot();
    showBenchToast(`RESET ${id.toUpperCase()} DEFAULTS`, { durationMs: 1400 });
  }

  private renderAll(): void {
    this.renderTabs();
    this.seedInputEl.value = this.doc.seed;
    this.renderSvgOnly();
    this.renderInspector();
    this.syncHistoryButtons();
  }

  /** Fast live redraw without rebuilding inspector DOM (preserves slider drag & typed focus). */
  private renderSvgOnly(): void {
    const prevW = this.lastBuild.width;
    const prevH = this.lastBuild.height;
    this.lastBuild = buildGeometerSvg(this.doc);

    this.surfaceEl.style.width = `${this.lastBuild.width}px`;
    this.surfaceEl.style.height = `${this.lastBuild.height}px`;
    const isAlpha = this.lastBuild.colors.paper === null;
    this.surfaceEl.classList.toggle('is-alpha', isAlpha);
    this.surfaceEl.classList.toggle('alpha-light-check', isAlpha && isDarkHex(this.lastBuild.colors.ink));
    this.alphaBtn?.classList.toggle('active', isAlpha);

    const dragHint = this.getCanvasDragHint();
    this.surfaceEl.dataset.dragMode = dragHint.mode;
    this.svgHostEl.innerHTML = this.lastBuild.svg;

    const refImg = this.surfaceEl.querySelector<HTMLImageElement>('#geo-ref-underlay');
    if (refImg) {
      if (this.refUnderlay && this.refUnderlay.visible) {
        refImg.src = this.refUnderlay.url;
        refImg.style.opacity = String(this.refUnderlay.opacity);
        refImg.style.display = 'block';
      } else {
        refImg.style.display = 'none';
      }
    }

    if (prevW !== this.lastBuild.width || prevH !== this.lastBuild.height) {
      this.viewport?.fit();
    }

    const genMeta = GENERATOR_LIST.find((g) => g.id === this.doc.activeGenerator)!;
    this.statusLeftEl.innerHTML = `<strong>${genMeta.code} ${genMeta.label}</strong> · ${esc(
      this.lastBuild.metaLabel
    )} · ${this.lastBuild.width}×${this.lastBuild.height}px · ${this.lastBuild.elementCount} VECTORS`;
    this.renderStatusHint();
    this.sheet?.refresh(this.doc);
  }

  private renderStatusHint(): void {
    if (this.sheet?.isOpen()) {
      this.statusRightEl.textContent = '[R] REROLL · [S]/[ESC] CLOSE · [1–9] MODE';
      return;
    }
    this.statusRightEl.textContent = `${this.getCanvasDragHint().label} · [1–9] MODE · [R] SHUFFLE · [S] SHEET · [0] FIT`;
  }

  private renderInspector(): void {
    this.trayHandle?.destroy();
    this.trayHandle = null;
    const activeMeta = GENERATOR_LIST.find((g) => g.id === this.doc.activeGenerator)!;
    const activePal = getBenchPalette(this.doc.paletteId);
    const palBadge = this.doc.useCustomColors
      ? 'CUSTOM'
      : this.doc.transparentGround || activePal.bg === null
      ? 'ALPHA'
      : activePal.name;

    this.inspectorEl.innerHTML = `
      ${this.renderAccordion(
        'generator',
        `${activeMeta.code} ${activeMeta.label}`,
        this.getActiveModeBadge(),
        this.renderGeneratorControls()
      )}
      ${this.renderAccordion('palette', 'PALETTE & GROUND', palBadge, this.renderPaletteControls())}
      ${this.renderAccordion('plate', 'PLATE & STROKE', this.doc.aspect, this.renderPlateControls())}
      ${this.renderAccordion('recipe', 'RECIPE & SEND', 'JSON / BUS', this.renderRecipeControls())}
    `;

    // Bind accordion headers
    this.inspectorEl.querySelectorAll<HTMLElement>('.acc-head').forEach((head) => {
      head.addEventListener('click', () => {
        const id = head.dataset.acc as AccordionId;
        this.openSections[id] = !this.openSections[id];
        head.closest('.acc-section')?.classList.toggle('collapsed', !this.openSections[id]);
      });
    });

    this.bindGeneratorControls();
    this.bindPaletteControls();
    this.bindPlateControls();
    this.bindRecipeControls();
  }

  private renderAccordion(id: AccordionId, title: string, badge: string, bodyHtml: string): string {
    const open = this.openSections[id];
    return `
      <section class="acc-section ${open ? '' : 'collapsed'}">
        <div class="acc-head" data-acc="${id}">
          <div class="acc-head-left">
            <span class="acc-title">${esc(title)}</span>
            <span class="acc-badge">${esc(badge)}</span>
          </div>
          <span class="acc-chev">▾</span>
        </div>
        <div class="acc-body">${bodyHtml}</div>
      </section>`;
  }

  private getActiveModeBadge(): string {
    const id = this.doc.activeGenerator;
    if (id === 'globe') return this.doc.params.globe.projection.toUpperCase();
    if (id === 'tunnel') {
      const s = this.doc.params.tunnel.style;
      if (s === 'corridor') return 'VAULT';
      if (s === 'horizon') return 'MONOLITHS';
      return s.toUpperCase();
    }
    if (id === 'mesh') {
      const m = this.doc.params.mesh;
      return m.surface === 'primitive' ? m.primitive.toUpperCase() : m.surface.toUpperCase();
    }
    if (id === 'signal') {
      const m = this.doc.params.signal.mode;
      if (m === 'flowfield') return 'FLOW FIELD';
      if (m === 'logic-bus') return 'LOGIC BUS';
      return m.toUpperCase();
    }
    if (id === 'radar') return this.doc.params.radar.mode.toUpperCase();
    if (id === 'vortex') return this.doc.params.vortex.mode.replace('-', ' ').toUpperCase();
    if (id === 'trail') return this.doc.params.trail.spine.toUpperCase();
    if (id === 'glyph') {
      const g = this.doc.params.glyph;
      return g.gridSize > 1 ? `${g.mixModes ? 'MIXED' : g.mode.toUpperCase()} ${g.gridSize}×${g.gridSize}` : g.mode.toUpperCase();
    }
    return this.doc.params.sigil.mode.replace('-', ' ').toUpperCase();
  }

  private renderPresetStrip(gen: GeneratorId): string {
    const list = GEOMETER_PRESETS.filter((p) => p.generator === gen);
    return `
      <div class="param-top" style="margin-top:4px"><span>PRESETS</span></div>
      <div class="preset-strip">
        ${list
          .map(
            (p) => `
            <button type="button" class="preset-btn" data-preset="${p.id}">
              ${esc(p.name)}
              <span class="preset-sub">${esc(p.sub)}</span>
            </button>`
          )
          .join('')}
      </div>`;
  }

  private renderGeneratorControls(): string {
    const id = this.doc.activeGenerator;

    if (id === 'globe') {
      const p = this.doc.params.globe;
      const is3D = p.projection === 'orthographic' || p.projection === 'armillary';
      const isInterrupted = p.projection === 'interrupted';
      return `
        <div class="seg-grid c2">
          <button type="button" class="seg-opt ${p.projection === 'orthographic' ? 'active' : ''}" data-globe-proj="orthographic">ORTHOGRAPHIC</button>
          <button type="button" class="seg-opt ${p.projection === 'interrupted' ? 'active' : ''}" data-globe-proj="interrupted">INTERRUPTED</button>
          <button type="button" class="seg-opt ${p.projection === 'azimuthal' ? 'active' : ''}" data-globe-proj="azimuthal">AZIMUTHAL</button>
          <button type="button" class="seg-opt ${p.projection === 'armillary' ? 'active' : ''}" data-globe-proj="armillary">ARMILLARY</button>
        </div>
        <div class="param-top"><span>SURFACE MASS</span></div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.surfaceFill === 'wire' ? 'active' : ''}" data-globe-fill="wire">WIRE</button>
          <button type="button" class="seg-opt ${p.surfaceFill === 'checker' ? 'active' : ''}" data-globe-fill="checker">CHECKER</button>
          <button type="button" class="seg-opt ${p.surfaceFill === 'crescent' ? 'active' : ''}" data-globe-fill="crescent">CRESCENT</button>
        </div>
        ${renderSliderHtml({ id: 'g-meridians', label: 'MERIDIANS', value: p.meridians, min: 4, max: 32, hardMin: 2, hardMax: 72, step: 1 })}
        ${renderSliderHtml({ id: 'g-parallels', label: 'PARALLELS', value: p.parallels, min: 3, max: 20, hardMin: 2, hardMax: 48, step: 1 })}
        ${isInterrupted ? renderSliderHtml({ id: 'g-lobes', label: 'MAP LOBES', value: p.lobes, min: 3, max: 8, hardMin: 2, hardMax: 12, step: 1 }) : ''}
        ${is3D ? renderSliderHtml({ id: 'g-tiltx', label: 'AXIAL PITCH', value: p.tiltX, min: -75, max: 75, hardMin: -90, hardMax: 90, step: 1, unit: '°' }) : ''}
        ${!isInterrupted ? renderSliderHtml({ id: 'g-tilty', label: 'LONGITUDE SPIN', value: p.tiltY, min: -180, max: 180, hardMin: -360, hardMax: 360, step: 1, unit: '°' }) : ''}
        ${!isInterrupted ? renderSliderHtml({ id: 'g-tiltz', label: 'AXIAL ROLL', value: p.tiltZ, min: -60, max: 60, hardMin: -180, hardMax: 180, step: 1, unit: '°' }) : ''}
        ${
          is3D
            ? `
            <div class="param-top"><span>BACK HEMISPHERE</span></div>
            <div class="seg-grid">
              <button type="button" class="seg-opt ${p.backface === 'hidden' ? 'active' : ''}" data-globe-back="hidden">HIDDEN</button>
              <button type="button" class="seg-opt ${p.backface === 'dashed' ? 'active' : ''}" data-globe-back="dashed">DASHED</button>
              <button type="button" class="seg-opt ${p.backface === 'solid' ? 'active' : ''}" data-globe-back="solid">SOLID</button>
            </div>`
            : ''
        }
        ${!isInterrupted ? renderSliderHtml({ id: 'g-orbits', label: 'ORBITAL RINGS', value: p.orbitRings, min: 0, max: 4, hardMin: 0, hardMax: 8, step: 1 }) : ''}
        ${!isInterrupted && p.orbitRings > 0 ? renderSliderHtml({ id: 'g-orbittilt', label: 'ORBIT INCLINATION', value: p.orbitTilt, min: -80, max: 80, hardMin: -90, hardMax: 90, step: 1, unit: '°' }) : ''}
        ${renderToggleHtml('g-reticle', 'TARGET RETICLE & TICKS', p.reticle)}
        ${renderToggleHtml('g-accent', 'SPOT EQUATOR & ORBIT', p.accentEquator)}
        ${this.renderPresetStrip('globe')}
      `;
    }

    if (id === 'tunnel') {
      const p = this.doc.params.tunnel;
      const hasSection = p.style === 'corridor' || p.style === 'wormhole';
      const isHorizon = p.style === 'horizon';
      return `
        <div class="seg-grid c2">
          <button type="button" class="seg-opt ${p.style === 'funnel' ? 'active' : ''}" data-tun-style="funnel">GRAVITY WELL</button>
          <button type="button" class="seg-opt ${p.style === 'corridor' ? 'active' : ''}" data-tun-style="corridor">VAULT</button>
          <button type="button" class="seg-opt ${p.style === 'wormhole' ? 'active' : ''}" data-tun-style="wormhole">WORMHOLE</button>
          <button type="button" class="seg-opt ${isHorizon ? 'active' : ''}" data-tun-style="horizon">MONOLITHS</button>
        </div>
        ${
          hasSection
            ? `
            <div class="param-top"><span>CROSS-SECTION</span></div>
            <div class="seg-grid c5">
              <button type="button" class="seg-opt ${p.section === 'rect' ? 'active' : ''}" data-tun-sec="rect">RECT</button>
              <button type="button" class="seg-opt ${p.section === 'arch' ? 'active' : ''}" data-tun-sec="arch">ARCH</button>
              <button type="button" class="seg-opt ${p.section === 'octagon' ? 'active' : ''}" data-tun-sec="octagon">OCT</button>
              <button type="button" class="seg-opt ${p.section === 'circle' ? 'active' : ''}" data-tun-sec="circle">CIRC</button>
              <button type="button" class="seg-opt ${p.section === 'diamond' ? 'active' : ''}" data-tun-sec="diamond">DIAM</button>
            </div>`
            : ''
        }
        ${renderSliderHtml({ id: 't-rings', label: isHorizon ? 'GRID ROWS / SLABS' : 'DEPTH RINGS', value: p.rings, min: 5, max: 32, hardMin: 3, hardMax: 64, step: 1 })}
        ${renderSliderHtml({ id: 't-ribs', label: isHorizon ? 'GRID COLUMNS' : 'RADIAL RIBS', value: p.ribs, min: 4, max: 32, hardMin: 4, hardMax: 64, step: 2 })}
        ${renderSliderHtml({ id: 't-bend', label: isHorizon ? 'LANE SPREAD' : 'SPINE BEND', value: p.bend, min: -1.0, max: 1.0, hardMin: -1.6, hardMax: 1.6, step: 0.04, decimals: 2 })}
        ${renderSliderHtml({ id: 't-curve', label: 'DEPTH CURVATURE', value: p.depthCurve, min: 0.4, max: 3.0, hardMin: 0.25, hardMax: 5.0, step: 0.05, decimals: 2 })}
        ${renderSliderHtml({ id: 't-aperture', label: isHorizon ? 'MONOLITH WIDTH' : 'THROAT APERTURE', value: p.aperture, min: 0.04, max: 0.42, hardMin: 0.02, hardMax: 0.6, step: 0.01, decimals: 2 })}
        ${renderSliderHtml({ id: 't-vx', label: 'VANISHING X', value: p.vanishX, min: -0.38, max: 0.38, hardMin: -0.6, hardMax: 0.6, step: 0.01, decimals: 2 })}
        ${renderSliderHtml({ id: 't-vy', label: 'VANISHING Y', value: p.vanishY, min: -0.38, max: 0.38, hardMin: -0.6, hardMax: 0.6, step: 0.01, decimals: 2 })}
        ${!isHorizon ? renderSliderHtml({ id: 't-twist', label: 'AXIAL TWIST', value: p.twist, min: -90, max: 90, hardMin: -270, hardMax: 270, step: 1, unit: '°' }) : ''}
        ${renderSliderHtml({ id: 't-mouth', label: 'FRAME SPREAD', value: p.mouthScale, min: 0.6, max: 1.35, hardMin: 0.4, hardMax: 1.8, step: 0.02, decimals: 2 })}
        ${renderToggleHtml('t-checker', 'CHECKERBOARD CELLS', p.checkerFill)}
        ${renderToggleHtml('t-solidcore', isHorizon ? 'ECLIPSE BEACON' : 'BLACKOUT CORE', p.solidCore)}
        ${renderToggleHtml('t-accent', isHorizon ? 'SPOT HORIZON & SLAB' : 'SPOT CORE / HORIZON', p.accentCore)}
        ${this.renderPresetStrip('tunnel')}
      `;
    }

    if (id === 'mesh') {
      const p = this.doc.params.mesh;
      const isGeodesic = p.surface === 'geodesic';
      const isPrim = p.surface === 'primitive';
      const prims: Array<[typeof p.primitive, string]> = [
        ['cube', 'CUBE'], ['pyramid', 'PYRAMID'], ['prism', 'PRISM'], ['octahedron', 'OCTA'],
        ['cylinder', 'CYLINDER'], ['cone', 'CONE'], ['stairs', 'STAIRS'],
      ];
      return `
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.surface === 'terrain' ? 'active' : ''}" data-mesh-surf="terrain">TERRAIN</button>
          <button type="button" class="seg-opt ${p.surface === 'blob' ? 'active' : ''}" data-mesh-surf="blob">BLOB</button>
          <button type="button" class="seg-opt ${p.surface === 'geodesic' ? 'active' : ''}" data-mesh-surf="geodesic">GEODESIC</button>
        </div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.surface === 'ribbon' ? 'active' : ''}" data-mesh-surf="ribbon">MÖBIUS</button>
          <button type="button" class="seg-opt ${p.surface === 'torus' ? 'active' : ''}" data-mesh-surf="torus">TORUS</button>
          <button type="button" class="seg-opt ${isPrim ? 'active' : ''}" data-mesh-surf="primitive">SOLIDS</button>
        </div>
        ${
          isPrim
            ? `<div class="param-top"><span>SOLID</span></div>
          <div class="seg-grid c4">
            ${prims.map(([k, label]) => `<button type="button" class="seg-opt ${p.primitive === k ? 'active' : ''}" data-mesh-prim="${k}">${label}</button>`).join('')}
          </div>`
            : ''
        }
        <div class="param-top"><span>SURFACE SHADING</span></div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.fillMode === 'wireframe' ? 'active' : ''}" data-mesh-fill="wireframe">WIRE</button>
          <button type="button" class="seg-opt ${p.fillMode === 'occluded' ? 'active' : ''}" data-mesh-fill="occluded">OCCLUDED</button>
          <button type="button" class="seg-opt ${p.fillMode === 'checker' ? 'active' : ''}" data-mesh-fill="checker">CHECKER</button>
        </div>
        ${renderSliderHtml({ id: 'm-cols', label: isGeodesic ? 'SUBDIVISION' : isPrim ? (p.primitive === 'cylinder' || p.primitive === 'cone' ? 'SEGMENTS' : 'FACE GRID') : 'U DIVISIONS', value: p.cols, min: 8, max: 40, hardMin: 4, hardMax: 72, step: 1 })}
        ${!isGeodesic ? renderSliderHtml({ id: 'm-rows', label: isPrim ? (p.primitive === 'stairs' ? 'STEPS' : 'BANDS') : 'V DIVISIONS', value: p.rows, min: 6, max: 36, hardMin: 4, hardMax: 72, step: 1 }) : ''}
        ${renderSliderHtml({ id: 'm-pitch', label: 'CAMERA PITCH', value: p.pitch, min: 10, max: 80, hardMin: -85, hardMax: 85, step: 1, unit: '°' })}
        ${renderSliderHtml({ id: 'm-yaw', label: 'CAMERA YAW', value: p.yaw, min: -180, max: 180, hardMin: -360, hardMax: 360, step: 1, unit: '°' })}
        ${renderSliderHtml({ id: 'm-amp', label: isGeodesic ? 'SPIKE / WARP' : isPrim ? 'HEIGHT' : 'DISPLACEMENT', value: p.amplitude, min: 0, max: 1.4, hardMin: 0, hardMax: 2.4, step: 0.02, decimals: 2 })}
        ${
          isPrim
            ? renderSliderHtml({ id: 'm-taper', label: 'TAPER', value: p.taper, min: 0, max: 0.98, hardMin: 0, hardMax: 0.98, step: 0.02, decimals: 2 })
            : renderSliderHtml({ id: 'm-freq', label: 'WAVE FREQUENCY', value: p.frequency, min: 0.5, max: 4.5, hardMin: 0.2, hardMax: 10, step: 0.05, decimals: 2 })
        }
        ${renderSliderHtml({ id: 'm-twist', label: p.surface === 'ribbon' ? 'HALF-TURNS' : p.surface === 'blob' ? 'PINCH / TWIST' : isPrim ? 'TWIST' : 'TWIST / PINCH', value: p.twist, min: -2, max: 2, hardMin: -6, hardMax: 6, step: 0.05, decimals: 2 })}
        ${renderToggleHtml('m-accent', isGeodesic ? 'SPOT VERTEX NODES' : isPrim ? 'SPOT TOP EDGE' : 'SPOT RIDGE / SPINE', p.accentContour)}
        ${this.renderPresetStrip('mesh')}
      `;
    }

    if (id === 'signal') {
      const p = this.doc.params.signal;
      const isFlow = p.mode === 'flowfield';
      const isLogic = p.mode === 'logic-bus';
      const tracesLabel = isLogic
        ? 'CHANNEL COUNT'
        : isFlow
        ? 'STREAM DENSITY'
        : p.mode === 'wavefield'
        ? 'SCANLINE DENSITY'
        : 'TRACE COUNT';
      const freqALabel = isFlow
        ? 'DIPOLE POLES'
        : isLogic
        ? 'CLOCK CYCLES'
        : p.mode === 'spectrum'
        ? 'BAND RESOLUTION'
        : 'PRIMARY FREQ A';
      const freqBLabel = isFlow ? 'CURL SCALE' : isLogic ? 'BIT FLIP RATE' : 'HARMONIC FREQ B';
      const phaseLabel = isLogic ? 'TRIGGER STROBE' : isFlow ? 'DIPOLE AXIS' : 'PHASE SHIFT';
      const modLabel = isFlow ? 'CURL TURBULENCE' : isLogic ? 'PULSE DENSITY' : 'MODULATION';
      const fillLabel = isLogic
        ? 'HIGH-STATE FILL'
        : isFlow
        ? 'DIRECTION ARROWS'
        : 'SOLID SILHOUETTE';
      return `
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.mode === 'harmonics' ? 'active' : ''}" data-sig-mode="harmonics">HARMONICS</button>
          <button type="button" class="seg-opt ${p.mode === 'lissajous' ? 'active' : ''}" data-sig-mode="lissajous">LISSAJOUS</button>
          <button type="button" class="seg-opt ${p.mode === 'spectrum' ? 'active' : ''}" data-sig-mode="spectrum">SPECTRUM</button>
          <button type="button" class="seg-opt ${p.mode === 'wavefield' ? 'active' : ''}" data-sig-mode="wavefield">WAVEFIELD</button>
          <button type="button" class="seg-opt ${isFlow ? 'active' : ''}" data-sig-mode="flowfield">FLOW FIELD</button>
          <button type="button" class="seg-opt ${isLogic ? 'active' : ''}" data-sig-mode="logic-bus">LOGIC BUS</button>
        </div>
        ${p.mode !== 'spectrum' ? renderSliderHtml({ id: 's-traces', label: tracesLabel, value: p.traces, min: 1, max: 22, hardMin: 1, hardMax: 60, step: 1 }) : ''}
        ${renderSliderHtml({ id: 's-fa', label: freqALabel, value: p.freqA, min: 1, max: 12, hardMin: 1, hardMax: 32, step: 1 })}
        ${renderSliderHtml({ id: 's-fb', label: freqBLabel, value: p.freqB, min: 1, max: 12, hardMin: 1, hardMax: 32, step: 1 })}
        ${!isLogic ? renderSliderHtml({ id: 's-damp', label: isFlow ? 'STREAM LENGTH' : p.mode === 'wavefield' ? 'EDGE FALLOFF' : 'DAMPING DECAY', value: p.damping, min: 0, max: 3.0, hardMin: 0, hardMax: 6.0, step: 0.05, decimals: 2 }) : ''}
        ${renderSliderHtml({ id: 's-phase', label: phaseLabel, value: p.phase, min: 0, max: 360, hardMin: -360, hardMax: 720, step: 1, unit: '°' })}
        ${renderSliderHtml({ id: 's-mod', label: modLabel, value: p.modulation, min: 0, max: 1.0, hardMin: 0, hardMax: 2.0, step: 0.02, decimals: 2 })}
        ${renderToggleHtml('s-filled', fillLabel, p.filledTrace)}
        ${renderToggleHtml('s-grat', 'TECHNICAL GRATICULE', p.graticule)}
        ${renderToggleHtml('s-accent', isLogic ? 'SPOT TRIGGER & BUS' : isFlow ? 'SPOT POLES & FLOW' : 'SPOT ENVELOPE / PEAK', p.accentPeak)}
        ${this.renderPresetStrip('signal')}
      `;
    }

    if (id === 'radar') {
      const p = this.doc.params.radar;
      const isPolar = p.mode === 'polar';
      const isAstro = p.mode === 'astrolabe';
      const isFresnel = p.mode === 'fresnel';
      const showOffset = p.mode === 'reticle' || isAstro || (isFresnel && p.poles > 1);
      const showSpokes = !isFresnel || p.poles === 1;
      const offsetLabel = isAstro
        ? 'ZENITH LATITUDE'
        : isFresnel
        ? 'POLE SEPARATION'
        : 'TARGET OFFSET';
      const angleLabel = isAstro
        ? 'ALIDADE ANGLE'
        : isFresnel
        ? 'AXIS ROTATION'
        : 'SWEEP ANGLE';
      return `
        <div class="seg-grid c2">
          <button type="button" class="seg-opt ${isPolar ? 'active' : ''}" data-rad-mode="polar">POLAR</button>
          <button type="button" class="seg-opt ${isAstro ? 'active' : ''}" data-rad-mode="astrolabe">ASTROLABE</button>
          <button type="button" class="seg-opt ${isFresnel ? 'active' : ''}" data-rad-mode="fresnel">FRESNEL</button>
          <button type="button" class="seg-opt ${p.mode === 'reticle' ? 'active' : ''}" data-rad-mode="reticle">RETICLE</button>
        </div>
        ${isFresnel ? renderSliderHtml({ id: 'r-poles', label: 'INTERFERENCE POLES', value: p.poles, min: 1, max: 4, hardMin: 1, hardMax: 6, step: 1 }) : ''}
        ${isPolar ? renderSliderHtml({ id: 'r-harm', label: 'HARMONIC ORDER', value: p.harmonics, min: 1, max: 9, hardMin: 1, hardMax: 18, step: 1 }) : ''}
        ${renderSliderHtml({ id: 'r-rings', label: isFresnel ? 'OPTICAL ZONES' : isAstro ? 'ALTITUDE ARCS' : 'CONCENTRIC RINGS', value: p.rings, min: 3, max: 28, hardMin: 2, hardMax: 64, step: 1 })}
        ${showSpokes ? renderSliderHtml({ id: 'r-spokes', label: isFresnel ? 'CROSS-GRATING' : 'AZIMUTH SPOKES', value: p.spokes, min: 4, max: 36, hardMin: 2, hardMax: 72, step: 2 }) : ''}
        ${showOffset ? renderSliderHtml({ id: 'r-offset', label: offsetLabel, value: p.offset, min: 0, max: 0.45, hardMin: 0, hardMax: 0.85, step: 0.01, decimals: 2 }) : ''}
        ${renderSliderHtml({ id: 'r-angle', label: angleLabel, value: p.sweepAngle, min: 0, max: 360, hardMin: -360, hardMax: 720, step: 1, unit: '°' })}
        ${isPolar ? renderSliderHtml({ id: 'r-span', label: 'SWEEP ARC SPAN', value: p.sweepSpan, min: 15, max: 240, hardMin: 5, hardMax: 350, step: 1, unit: '°' }) : ''}
        ${isPolar || isAstro ? renderSliderHtml({ id: 'r-pts', label: isAstro ? 'STAR NODES' : 'BAR RESOLUTION', value: p.dataPoints, min: 4, max: 18, hardMin: 3, hardMax: 48, step: 1 }) : ''}
        ${renderToggleHtml('r-ticks', 'CALIBRATED DEGREE RING', p.ticks)}
        ${renderToggleHtml('r-accent', isAstro ? 'SPOT ALIDADE & STARS' : isFresnel ? 'SPOT RING / FOCAL AXIS' : 'SPOT SWEEP / TARGET', p.accentSweep)}
        ${this.renderPresetStrip('radar')}
      `;
    }

    if (id === 'vortex') {
      const p = this.doc.params.vortex;
      const isKnot = p.mode === 'knot';
      const isRosette = p.mode === 'rosette';
      const isEmblem = p.mode === 'emblem';
      return `
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.mode === 'spiral-checker' ? 'active' : ''}" data-vor-mode="spiral-checker">SPIRAL</button>
          <button type="button" class="seg-opt ${p.mode === 'starburst' ? 'active' : ''}" data-vor-mode="starburst">STARBURST</button>
          <button type="button" class="seg-opt ${p.mode === 'rosette' ? 'active' : ''}" data-vor-mode="rosette">ROSETTE</button>
        </div>
        <div class="seg-grid c2">
          <button type="button" class="seg-opt ${p.mode === 'knot' ? 'active' : ''}" data-vor-mode="knot">TORUS KNOT</button>
          <button type="button" class="seg-opt ${p.mode === 'emblem' ? 'active' : ''}" data-vor-mode="emblem">EMBLEM STAMP</button>
        </div>
        ${
          isRosette
            ? `
            <div class="param-top"><span>ROSETTE STYLE</span></div>
            <div class="seg-grid c4">
              <button type="button" class="seg-opt ${p.rosetteStyle === 'auto' ? 'active' : ''}" data-vor-ros="auto">AUTO</button>
              <button type="button" class="seg-opt ${p.rosetteStyle === 'spirograph' ? 'active' : ''}" data-vor-ros="spirograph">SPIRO</button>
              <button type="button" class="seg-opt ${p.rosetteStyle === 'blades' ? 'active' : ''}" data-vor-ros="blades">BLADES</button>
              <button type="button" class="seg-opt ${p.rosetteStyle === 'shells' ? 'active' : ''}" data-vor-ros="shells">SHELLS</button>
            </div>`
            : ''
        }
        ${
          isEmblem
            ? `
            <div class="param-top"><span>EMBLEM ARCHETYPE</span></div>
            <div class="seg-grid c5">
              <button type="button" class="seg-opt ${p.emblemStyle === 'auto' ? 'active' : ''}" data-vor-emb="auto">AUTO</button>
              <button type="button" class="seg-opt ${p.emblemStyle === 'eclipse' ? 'active' : ''}" data-vor-emb="eclipse">ECLIPSE</button>
              <button type="button" class="seg-opt ${p.emblemStyle === 'turret' ? 'active' : ''}" data-vor-emb="turret">TURRET</button>
              <button type="button" class="seg-opt ${p.emblemStyle === 'hatched' ? 'active' : ''}" data-vor-emb="hatched">HATCH</button>
              <button type="button" class="seg-opt ${p.emblemStyle === 'monolith' ? 'active' : ''}" data-vor-emb="monolith">MONO</button>
            </div>`
            : ''
        }
        ${
          isKnot
            ? `
            ${renderSliderHtml({ id: 'v-knotp', label: 'KNOT LOBES (P)', value: p.knotP, min: 2, max: 9, hardMin: 2, hardMax: 12, step: 1 })}
            ${renderSliderHtml({ id: 'v-knotq', label: 'WEAVE CROSSINGS (Q)', value: p.knotQ, min: 2, max: 11, hardMin: 2, hardMax: 15, step: 1 })}`
            : `
            ${renderSliderHtml({ id: 'v-sectors', label: isEmblem ? 'SYMMETRY ORDER' : 'RADIAL SECTORS', value: p.sectors, min: 6, max: 48, hardMin: 4, hardMax: 96, step: 2 })}
            ${renderSliderHtml({ id: 'v-tiers', label: 'CONCENTRIC TIERS', value: p.tiers, min: 4, max: 24, hardMin: 2, hardMax: 48, step: 1 })}`
        }
        ${renderSliderHtml({ id: 'v-twist', label: isKnot ? 'KNOT ROTATION' : 'SPIRAL TWIST', value: p.twist, min: -180, max: 180, hardMin: -540, hardMax: 540, step: 1, unit: '°' })}
        ${renderSliderHtml({ id: 'v-duty', label: isKnot ? 'RIBBON WIDTH' : 'FILL DUTY / TAPER', value: p.duty, min: 0.15, max: 0.85, hardMin: 0.05, hardMax: 0.98, step: 0.01, decimals: 2 })}
        ${!isKnot ? renderSliderHtml({ id: 'v-core', label: 'CORE APERTURE', value: p.coreRatio, min: 0.02, max: 0.52, hardMin: 0.01, hardMax: 0.75, step: 0.01, decimals: 2 }) : ''}
        ${renderSliderHtml({ id: 'v-warp', label: isKnot ? 'TUBE DEPTH' : 'RADIAL ACCEL', value: p.warp, min: -0.8, max: 0.9, hardMin: -1.6, hardMax: 1.6, step: 0.02, decimals: 2 })}
        ${renderToggleHtml('v-frame', 'STAMP REGISTRATION BORDER', p.stampFrame)}
        ${renderToggleHtml('v-accent', 'SPOT ACCENT BAND', p.accentBand)}
        ${this.renderPresetStrip('vortex')}
      `;
    }

    if (id === 'trail') {
      const p = this.doc.params.trail;
      return `
        <div class="param-top"><span>SPINE PATH</span></div>
        <div class="seg-grid c5">
          <button type="button" class="seg-opt ${p.spine === 's-curve' ? 'active' : ''}" data-tr-spine="s-curve">S-CURVE</button>
          <button type="button" class="seg-opt ${p.spine === 'arc' ? 'active' : ''}" data-tr-spine="arc">ARC</button>
          <button type="button" class="seg-opt ${p.spine === 'spiral' ? 'active' : ''}" data-tr-spine="spiral">SPIRAL</button>
          <button type="button" class="seg-opt ${p.spine === 'loop' ? 'active' : ''}" data-tr-spine="loop">LOOP</button>
          <button type="button" class="seg-opt ${p.spine === 'fan' ? 'active' : ''}" data-tr-spine="fan">FAN</button>
        </div>
        <div class="param-top"><span>SLICE SHAPE</span></div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.shape === 'circle' ? 'active' : ''}" data-tr-shape="circle">CIRCLE</button>
          <button type="button" class="seg-opt ${p.shape === 'square' ? 'active' : ''}" data-tr-shape="square">SQUARE</button>
          <button type="button" class="seg-opt ${p.shape === 'superellipse' ? 'active' : ''}" data-tr-shape="superellipse">SQUIRCLE</button>
          <button type="button" class="seg-opt ${p.shape === 'pill' ? 'active' : ''}" data-tr-shape="pill">PILL</button>
          <button type="button" class="seg-opt ${p.shape === 'triangle' ? 'active' : ''}" data-tr-shape="triangle">TRIANGLE</button>
          <button type="button" class="seg-opt ${p.shape === 'star' ? 'active' : ''}" data-tr-shape="star">STAR</button>
        </div>
        <div class="param-top"><span>STACK STYLE</span></div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.style === 'stacked' ? 'active' : ''}" data-tr-style="stacked">STACKED</button>
          <button type="button" class="seg-opt ${p.style === 'alternating' ? 'active' : ''}" data-tr-style="alternating">ZEBRA</button>
          <button type="button" class="seg-opt ${p.style === 'wire' ? 'active' : ''}" data-tr-style="wire">SLINKY</button>
        </div>
        ${renderSliderHtml({ id: 'tr-slices', label: 'SLICE COUNT', value: p.slices, min: 6, max: 56, hardMin: 3, hardMax: 120, step: 1 })}
        ${renderSliderHtml({ id: 'tr-spread', label: 'PATH SPREAD', value: p.spread, min: 0.15, max: 1.15, hardMin: 0.08, hardMax: 1.5, step: 0.02, decimals: 2 })}
        ${renderSliderHtml({ id: 'tr-taper', label: 'SCALE TAPER', value: p.taper, min: -0.85, max: 0.85, hardMin: -0.95, hardMax: 0.95, step: 0.02, decimals: 2 })}
        ${renderSliderHtml({ id: 'tr-twist', label: 'SPINE TWIST', value: p.twist, min: -360, max: 360, hardMin: -720, hardMax: 720, step: 2, unit: '°' })}
        ${renderSliderHtml({ id: 'tr-ar', label: 'SLICE ASPECT', value: p.aspectRatio, min: 0.35, max: 1.85, hardMin: 0.2, hardMax: 3.0, step: 0.02, decimals: 2 })}
        ${renderToggleHtml('tr-accent', 'SPOT LEAD FACE & SPINE', p.accentLead)}
        ${this.renderPresetStrip('trail')}
      `;
    }

    if (id === 'glyph') {
      const p = this.doc.params.glyph;
      const single = Math.round(p.gridSize) === 1;
      const modes: Array<[GlyphParams['mode'], string]> = [
        ['sparkle', 'SPARKLE'], ['star', 'STAR'], ['burst', 'BURST'], ['asterisk', 'ASTERISK'],
        ['flower', 'PETAL'], ['pinwheel', 'PINWHEEL'], ['orbit', 'ORBIT'], ['cluster', 'CLUSTER'],
      ];
      const pointsLabel: Record<GlyphParams['mode'], string> = {
        sparkle: 'TIPS', star: 'POINTS', burst: 'SPIKES', asterisk: 'RAYS',
        flower: 'PETALS', pinwheel: 'BLADES', orbit: 'ORBITS', cluster: 'SATELLITE TIPS',
      };
      const innerLabel: Record<GlyphParams['mode'], string> = {
        sparkle: 'BODY', star: 'INNER RADIUS', burst: 'INNER RADIUS', asterisk: 'RAY WIDTH',
        flower: 'PETAL WIDTH', pinwheel: 'BLADE SWEEP', orbit: 'ORBIT WIDTH', cluster: 'BODY',
      };
      return `
        <div class="seg-grid c4">
          ${modes.map(([m, label]) => `<button type="button" class="seg-opt ${p.mode === m ? 'active' : ''}" data-glyph-mode="${m}">${label}</button>`).join('')}
        </div>
        <div class="param-top"><span>RENDER</span></div>
        <div class="seg-grid">
          <button type="button" class="seg-opt ${p.style === 'solid' ? 'active' : ''}" data-glyph-style="solid">SOLID</button>
          <button type="button" class="seg-opt ${p.style === 'outline' ? 'active' : ''}" data-glyph-style="outline">OUTLINE</button>
          <button type="button" class="seg-opt ${p.style === 'echo' ? 'active' : ''}" data-glyph-style="echo">ECHO</button>
        </div>
        ${renderSliderHtml({ id: 'gl-points', label: pointsLabel[p.mode], value: p.points, min: 2, max: 36, hardMin: 2, hardMax: 64, step: 1 })}
        ${renderSliderHtml({ id: 'gl-inner', label: innerLabel[p.mode], value: p.inner, min: 0.04, max: 0.95, hardMin: 0.02, hardMax: 0.98, step: 0.01, decimals: 2 })}
        ${renderSliderHtml({ id: 'gl-curve', label: 'SOFTNESS', value: p.curve, min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 })}
        ${renderSliderHtml({ id: 'gl-twist', label: 'ROTATION', value: p.twist, min: -180, max: 180, hardMin: -360, hardMax: 360, step: 0.5, decimals: 1, unit: '°' })}
        ${renderSliderHtml({ id: 'gl-jitter', label: 'JITTER (SEED)', value: p.jitter, min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 })}
        ${p.style === 'echo' ? renderSliderHtml({ id: 'gl-echoes', label: 'ECHOES', value: p.echoes, min: 2, max: 10, hardMin: 2, hardMax: 16, step: 1 }) : ''}
        ${renderSliderHtml({ id: 'gl-grid', label: 'ICON SHEET (N×N)', value: p.gridSize, min: 1, max: 6, hardMin: 1, hardMax: 8, step: 1 })}
        <label class="toggle-row ${single ? 'is-disabled' : ''}" title="${single ? 'Needs an icon sheet of 2×2 or more' : 'Each cell picks its own glyph type'}">
          <span>MIX GLYPH TYPES</span>
          <input type="checkbox" id="chk-gl-mix" ${p.mixModes ? 'checked' : ''} ${single ? 'disabled' : ''}/>
        </label>
        ${renderToggleHtml('gl-accent', p.style === 'echo' ? 'SPOT INNERMOST ECHO' : 'SPOT CORE', p.accentCore)}
        ${this.renderPresetStrip('glyph')}
      `;
    }

    // SIGIL
    const p = this.doc.params.sigil;
    const isBauhaus = p.mode === 'bauhaus-grid';
    const isSingle = isBauhaus && Math.round(p.gridSize) === 1;
    const isStamp = p.mode === 'negative-stamp';
    const isWave = p.mode === 'wave-block';
    const minGrid = isBauhaus ? 1 : 2;
    return `
      <div class="seg-grid c2">
        <button type="button" class="seg-opt ${isBauhaus ? 'active' : ''}" data-sigil-mode="bauhaus-grid">BAUHAUS GRID</button>
        <button type="button" class="seg-opt ${isStamp ? 'active' : ''}" data-sigil-mode="negative-stamp">SWISS STAMP</button>
        <button type="button" class="seg-opt ${isWave ? 'active' : ''}" data-sigil-mode="wave-block">WAVE BLOCK</button>
        <button type="button" class="seg-opt ${p.mode === 'cellular' ? 'active' : ''}" data-sigil-mode="cellular">CELLULAR</button>
      </div>
      ${
        isSingle
          ? `
          <div class="param-top"><span>TILE SHAPE</span></div>
          <div class="seg-grid">
            <button type="button" class="seg-opt ${p.singleTile === 'auto' ? 'active' : ''}" data-sigil-tile="auto">AUTO</button>
            <button type="button" class="seg-opt ${p.singleTile === 'quarter-arc' ? 'active' : ''}" data-sigil-tile="quarter-arc">ARC</button>
            <button type="button" class="seg-opt ${p.singleTile === 'half-arch' ? 'active' : ''}" data-sigil-tile="half-arch">ARCH</button>
            <button type="button" class="seg-opt ${p.singleTile === 'eye' ? 'active' : ''}" data-sigil-tile="eye">EYE</button>
            <button type="button" class="seg-opt ${p.singleTile === 'hourglass' ? 'active' : ''}" data-sigil-tile="hourglass">HOURGLS</button>
            <button type="button" class="seg-opt ${p.singleTile === 'astroid-cut' ? 'active' : ''}" data-sigil-tile="astroid-cut">ASTROID</button>
            <button type="button" class="seg-opt ${p.singleTile === 'diag-slash' ? 'active' : ''}" data-sigil-tile="diag-slash">SLASH</button>
            <button type="button" class="seg-opt ${p.singleTile === 'triangle' ? 'active' : ''}" data-sigil-tile="triangle">TRI</button>
            <button type="button" class="seg-opt ${p.singleTile === 'concentric' ? 'active' : ''}" data-sigil-tile="concentric">FRAME</button>
            <button type="button" class="seg-opt ${p.singleTile === 'disc' ? 'active' : ''}" data-sigil-tile="disc">DISC</button>
            <button type="button" class="seg-opt ${p.singleTile === 'pill' ? 'active' : ''}" data-sigil-tile="pill">PILL</button>
            <button type="button" class="seg-opt ${p.singleTile === 'solid' ? 'active' : ''}" data-sigil-tile="solid">BLOCK</button>
          </div>
          ${
            p.singleTile !== 'auto'
              ? `
              <div class="param-top"><span>ROTATION</span></div>
              <div class="seg-grid c4">
                <button type="button" class="seg-opt ${p.singleRot === 0 ? 'active' : ''}" data-sigil-rot="0">0°</button>
                <button type="button" class="seg-opt ${p.singleRot === 1 ? 'active' : ''}" data-sigil-rot="1">90°</button>
                <button type="button" class="seg-opt ${p.singleRot === 2 ? 'active' : ''}" data-sigil-rot="2">180°</button>
                <button type="button" class="seg-opt ${p.singleRot === 3 ? 'active' : ''}" data-sigil-rot="3">270°</button>
              </div>`
              : ''
          }`
          : ''
      }
      ${
        isStamp
          ? `
          <div class="param-top"><span>STAMP MARK</span></div>
          <div class="seg-grid">
            <button type="button" class="seg-opt ${p.stampStyle === 'auto' ? 'active' : ''}" data-sigil-stamp="auto">AUTO</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'astroid' ? 'active' : ''}" data-sigil-stamp="astroid">ASTROID</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'utrack' ? 'active' : ''}" data-sigil-stamp="utrack">U-TRACK</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'clover' ? 'active' : ''}" data-sigil-stamp="clover">CLOVER</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'striped-disc' ? 'active' : ''}" data-sigil-stamp="striped-disc">STRIPED</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'pinwheel' ? 'active' : ''}" data-sigil-stamp="pinwheel">PINWHEEL</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'bracket' ? 'active' : ''}" data-sigil-stamp="bracket">BRACKET</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'maze' ? 'active' : ''}" data-sigil-stamp="maze">MAZE</button>
            <button type="button" class="seg-opt ${p.stampStyle === 'eclipse' ? 'active' : ''}" data-sigil-stamp="eclipse">ECLIPSE</button>
          </div>`
          : ''
      }
      ${
        isWave
          ? `
          <div class="param-top"><span>WAVE STYLE</span></div>
          <div class="seg-grid c5">
            <button type="button" class="seg-opt ${p.waveStyle === 'auto' ? 'active' : ''}" data-sigil-wave="auto">AUTO</button>
            <button type="button" class="seg-opt ${p.waveStyle === 'sawtooth' ? 'active' : ''}" data-sigil-wave="sawtooth">SAW</button>
            <button type="button" class="seg-opt ${p.waveStyle === 'offset-bars' ? 'active' : ''}" data-sigil-wave="offset-bars">BARS</button>
            <button type="button" class="seg-opt ${p.waveStyle === 'chevron' ? 'active' : ''}" data-sigil-wave="chevron">CHEV</button>
            <button type="button" class="seg-opt ${p.waveStyle === 'barcode' ? 'active' : ''}" data-sigil-wave="barcode">CODE</button>
          </div>`
          : ''
      }
      ${
        !isStamp && !isSingle
          ? `
          <div class="param-top"><span>SYMMETRY</span></div>
          <div class="seg-grid c4">
            <button type="button" class="seg-opt ${p.symmetry === 'quad' ? 'active' : ''}" data-sigil-sym="quad">QUAD</button>
            <button type="button" class="seg-opt ${p.symmetry === 'mirror-x' ? 'active' : ''}" data-sigil-sym="mirror-x">MIRROR</button>
            <button type="button" class="seg-opt ${p.symmetry === 'rotational' ? 'active' : ''}" data-sigil-sym="rotational">ROTATE</button>
            <button type="button" class="seg-opt ${p.symmetry === 'free' ? 'active' : ''}" data-sigil-sym="free">FREE</button>
          </div>`
          : ''
      }
      ${renderSliderHtml({ id: 'sg-grid', label: p.mode === 'cellular' ? 'MATRIX ORDER' : p.mode === 'wave-block' ? 'BANDS / TEETH' : 'GRID SIZE', value: p.gridSize, min: minGrid, max: 7, hardMin: minGrid, hardMax: 12, step: 1 })}
      ${!isSingle ? renderSliderHtml({ id: 'sg-dens', label: 'INK DENSITY', value: p.density, min: 0.2, max: 0.95, hardMin: 0.1, hardMax: 1.0, step: 0.02, decimals: 2 }) : ''}
      ${!isSingle || p.singleTile === 'auto' ? renderSliderHtml({ id: 'sg-round', label: isBauhaus ? 'CURVE / ANGLE MIX' : isWave ? 'SINE / SAWTOOTH' : 'ROUNDNESS', value: p.roundness, min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 }) : ''}
      ${!isStamp && !isSingle ? renderSliderHtml({ id: 'sg-gap', label: 'TILE GUTTER', value: p.gap, min: 0, max: 0.35, hardMin: 0, hardMax: 0.6, step: 0.01, decimals: 2 }) : ''}
      ${renderToggleHtml('sg-accent', isSingle ? 'SPOT DETAIL ACCENT' : 'SPOT ACCENT TILES', p.accentTiles)}
      ${this.renderPresetStrip('sigil')}
    `;
  }

  private renderPaletteControls(): string {
    const resolved = this.lastBuild.colors;
    const activeSpec = getBenchPalette(this.doc.paletteId);
    const isAlpha = this.doc.transparentGround || (!this.doc.useCustomColors && activeSpec.bg === null);
    return `
      <div class="swatch-grid">
        ${getAllBenchPalettes().map((pal) => {
          const active = !this.doc.useCustomColors && this.doc.paletteId === pal.id;
          const isPalAlpha = pal.bg === null;
          return `
            <button
              type="button"
              class="pal-btn ${active ? 'active' : ''}"
              data-pal="${pal.id}"
              title="${esc(pal.isCustom ? `${pal.name} (Shift+Click to remove)` : pal.name)}"
            >
              <span class="pal-chip ${isPalAlpha ? 'alpha' : ''}" style="${
                isPalAlpha ? '' : `background:${pal.previewBg};`
              }--chip-fg:${pal.previewFg}"></span>
              <span>${esc(pal.name.split('/')[0].trim())}</span>
            </button>`;
        }).join('')}
      </div>
      ${
        !this.doc.useCustomColors && activeSpec.isCustom
          ? `<button type="button" class="action-btn" id="btn-del-custom-pal" style="margin-bottom:6px">REMOVE CUSTOM PALETTE (${esc(activeSpec.name)}) ×</button>`
          : ''
      }
      ${renderToggleHtml('alpha-ground', 'TRANSPARENT ALPHA GROUND', isAlpha)}
      <div class="color-trio">
        <label class="color-cell" title="Paper / Background color">
          <input type="color" id="clr-paper" value="${resolved.paperSolid}" />
          <span>PAPER</span>
        </label>
        <label class="color-cell" title="Primary ink color">
          <input type="color" id="clr-ink" value="${resolved.ink}" />
          <span>INK</span>
        </label>
        <label class="color-cell" title="Spot accent color">
          <input type="color" id="clr-spot" value="${resolved.spot}" />
          <span>SPOT</span>
        </label>
      </div>
    `;
  }

  private renderPlateControls(): string {
    return `
      <div class="param-top"><span>CANVAS ASPECT</span></div>
      <div class="seg-grid c5">
        ${ASPECT_SPECS.map((a) => {
          const short = a.id === 'LETTER' ? 'LTR' : a.id.replace('x', '×');
          return `<button type="button" class="seg-opt ${this.doc.aspect === a.id ? 'active' : ''}" data-aspect="${a.id}" title="${esc(a.printNote ? `${a.label} (${a.printNote})` : a.label)}">${short}</button>`;
        }).join('')}
      </div>
      <div class="param-top"><span>PLATE FRAME</span></div>
      <div class="seg-grid c4">
        <button type="button" class="seg-opt ${this.doc.frameStyle === 'none' ? 'active' : ''}" data-frame="none">NONE</button>
        <button type="button" class="seg-opt ${this.doc.frameStyle === 'hairline' ? 'active' : ''}" data-frame="hairline">RULE</button>
        <button type="button" class="seg-opt ${this.doc.frameStyle === 'crops' ? 'active' : ''}" data-frame="crops">CROPS</button>
        <button type="button" class="seg-opt ${this.doc.frameStyle === 'spec-plate' ? 'active' : ''}" data-frame="spec-plate">SPEC</button>
      </div>
      ${renderSliderHtml({ id: 'p-stroke', label: 'STROKE WEIGHT', value: this.doc.strokeWidth, min: 0.6, max: 5.5, hardMin: 0.3, hardMax: 16, step: 0.1, decimals: 1, unit: 'px' })}
      ${renderSliderHtml({ id: 'p-scale', label: 'ARTWORK SCALE', value: this.doc.scale, min: 0.55, max: 1.35, hardMin: 0.25, hardMax: 2.2, step: 0.02, decimals: 2, unit: '×' })}
      ${renderSliderHtml({ id: 'p-pad', label: 'PLATE MARGIN', value: this.doc.padding, min: 20, max: 150, hardMin: 0, hardMax: 240, step: 2, unit: 'px' })}
    `;
  }

  private renderRecipeControls(): string {
    const refHtml = this.refUnderlay
      ? `
      <div class="recipe-row" style="margin-top:6px">
        <button type="button" class="action-btn ${this.refUnderlay.visible ? 'signal' : ''}" id="btn-ref-toggle">${
          this.refUnderlay.visible ? 'HIDE REF UNDERLAY' : 'SHOW REF UNDERLAY'
        }</button>
        <button type="button" class="action-btn" id="btn-ref-clear">CLEAR REF ×</button>
      </div>`
      : '';
    return `
      <div class="recipe-row">
        <button type="button" class="action-btn" id="btn-save-json">↓ SAVE .JSON</button>
        <button type="button" class="action-btn" id="btn-load-json">↑ LOAD .JSON</button>
      </div>
      <span id="geo-insp-sendto-slot"></span>
      ${refHtml}
      <div id="geo-bench-tray" style="margin-top:8px"></div>
    `;
  }

  private bindGeneratorControls(): void {
    const id = this.doc.activeGenerator;
    const live = () => this.renderSvgOnly();
    const commit = () => this.pushHistorySnapshot();

    // Preset strip buttons
    this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = GEOMETER_PRESETS.find((p) => p.id === btn.dataset.preset);
        if (!preset) return;
        preset.apply(this.doc);
        this.renderAll();
        this.pushHistorySnapshot();
        showBenchToast(`PRESET: ${preset.name}`, { durationMs: 1400 });
      });
    });

    if (id === 'globe') {
      const p = this.doc.params.globe;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-globe-proj]').forEach((b) => {
        b.addEventListener('click', () => {
          p.projection = b.dataset.globeProj as typeof p.projection;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-globe-fill]').forEach((b) => {
        b.addEventListener('click', () => {
          p.surfaceFill = b.dataset.globeFill as typeof p.surfaceFill;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-globe-back]').forEach((b) => {
        b.addEventListener('click', () => {
          p.backface = b.dataset.globeBack as typeof p.backface;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'g-meridians', min: 4, max: 32, hardMin: 2, hardMax: 72, step: 1 }, (v) => { p.meridians = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-parallels', min: 3, max: 20, hardMin: 2, hardMax: 48, step: 1 }, (v) => { p.parallels = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-lobes', min: 3, max: 8, hardMin: 2, hardMax: 12, step: 1 }, (v) => { p.lobes = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-tiltx', min: -75, max: 75, hardMin: -90, hardMax: 90, step: 1 }, (v) => { p.tiltX = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-tilty', min: -180, max: 180, hardMin: -360, hardMax: 360, step: 1 }, (v) => { p.tiltY = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-tiltz', min: -60, max: 60, hardMin: -180, hardMax: 180, step: 1 }, (v) => { p.tiltZ = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'g-orbits', min: 0, max: 4, hardMin: 0, hardMax: 8, step: 1 }, (v) => {
        const hadOrbits = p.orbitRings > 0;
        p.orbitRings = Math.round(v);
        if (hadOrbits !== (p.orbitRings > 0)) {
          this.renderAll();
        } else {
          live();
        }
      }, commit);
      bindSlider(this.inspectorEl, { id: 'g-orbittilt', min: -80, max: 80, hardMin: -90, hardMax: 90, step: 1 }, (v) => { p.orbitTilt = v; live(); }, commit);
      this.bindCheck('g-reticle', (c) => { p.reticle = c; live(); commit(); });
      this.bindCheck('g-accent', (c) => { p.accentEquator = c; live(); commit(); });
    } else if (id === 'tunnel') {
      const p = this.doc.params.tunnel;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-tun-style]').forEach((b) => {
        b.addEventListener('click', () => {
          p.style = b.dataset.tunStyle as typeof p.style;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-tun-sec]').forEach((b) => {
        b.addEventListener('click', () => {
          p.section = b.dataset.tunSec as typeof p.section;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 't-rings', min: 5, max: 32, hardMin: 3, hardMax: 64, step: 1 }, (v) => { p.rings = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-ribs', min: 4, max: 32, hardMin: 4, hardMax: 64, step: 2 }, (v) => { p.ribs = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-bend', min: -1.0, max: 1.0, hardMin: -1.6, hardMax: 1.6, step: 0.04, decimals: 2 }, (v) => { p.bend = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-curve', min: 0.4, max: 3.0, hardMin: 0.25, hardMax: 5.0, step: 0.05, decimals: 2 }, (v) => { p.depthCurve = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-aperture', min: 0.04, max: 0.42, hardMin: 0.02, hardMax: 0.6, step: 0.01, decimals: 2 }, (v) => { p.aperture = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-vx', min: -0.38, max: 0.38, hardMin: -0.6, hardMax: 0.6, step: 0.01, decimals: 2 }, (v) => { p.vanishX = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-vy', min: -0.38, max: 0.38, hardMin: -0.6, hardMax: 0.6, step: 0.01, decimals: 2 }, (v) => { p.vanishY = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-twist', min: -90, max: 90, hardMin: -270, hardMax: 270, step: 1 }, (v) => { p.twist = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 't-mouth', min: 0.6, max: 1.35, hardMin: 0.4, hardMax: 1.8, step: 0.02, decimals: 2 }, (v) => { p.mouthScale = v; live(); }, commit);
      this.bindCheck('t-checker', (c) => { p.checkerFill = c; live(); commit(); });
      this.bindCheck('t-solidcore', (c) => { p.solidCore = c; live(); commit(); });
      this.bindCheck('t-accent', (c) => { p.accentCore = c; live(); commit(); });
    } else if (id === 'mesh') {
      const p = this.doc.params.mesh;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-mesh-prim]').forEach((b) => {
        b.addEventListener('click', () => {
          p.primitive = b.dataset.meshPrim as typeof p.primitive;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'm-taper', min: 0, max: 0.98, hardMin: 0, hardMax: 0.98, step: 0.02, decimals: 2 }, (v) => { p.taper = v; live(); }, commit);
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-mesh-surf]').forEach((b) => {
        b.addEventListener('click', () => {
          const next = b.dataset.meshSurf as typeof p.surface;
          // solids start straight; a twist left over from terrain or blob just bends the box
          if (next === 'primitive' && p.surface !== 'primitive') p.twist = 0;
          p.surface = next;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-mesh-fill]').forEach((b) => {
        b.addEventListener('click', () => {
          p.fillMode = b.dataset.meshFill as typeof p.fillMode;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'm-cols', min: 8, max: 40, hardMin: 4, hardMax: 72, step: 1 }, (v) => { p.cols = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-rows', min: 6, max: 36, hardMin: 4, hardMax: 72, step: 1 }, (v) => { p.rows = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-pitch', min: 10, max: 80, hardMin: -85, hardMax: 85, step: 1 }, (v) => { p.pitch = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-yaw', min: -180, max: 180, hardMin: -360, hardMax: 360, step: 1 }, (v) => { p.yaw = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-amp', min: 0, max: 1.4, hardMin: 0, hardMax: 2.4, step: 0.02, decimals: 2 }, (v) => { p.amplitude = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-freq', min: 0.5, max: 4.5, hardMin: 0.2, hardMax: 10, step: 0.05, decimals: 2 }, (v) => { p.frequency = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'm-twist', min: -2, max: 2, hardMin: -6, hardMax: 6, step: 0.05, decimals: 2 }, (v) => { p.twist = v; live(); }, commit);
      this.bindCheck('m-accent', (c) => { p.accentContour = c; live(); commit(); });
    } else if (id === 'signal') {
      const p = this.doc.params.signal;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sig-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          p.mode = b.dataset.sigMode as typeof p.mode;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 's-traces', min: 1, max: 22, hardMin: 1, hardMax: 60, step: 1 }, (v) => { p.traces = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 's-fa', min: 1, max: 12, hardMin: 1, hardMax: 32, step: 1 }, (v) => { p.freqA = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 's-fb', min: 1, max: 12, hardMin: 1, hardMax: 32, step: 1 }, (v) => { p.freqB = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 's-damp', min: 0, max: 3.0, hardMin: 0, hardMax: 6.0, step: 0.05, decimals: 2 }, (v) => { p.damping = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 's-phase', min: 0, max: 360, hardMin: -360, hardMax: 720, step: 1 }, (v) => { p.phase = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 's-mod', min: 0, max: 1.0, hardMin: 0, hardMax: 2.0, step: 0.02, decimals: 2 }, (v) => { p.modulation = v; live(); }, commit);
      this.bindCheck('s-filled', (c) => { p.filledTrace = c; live(); commit(); });
      this.bindCheck('s-grat', (c) => { p.graticule = c; live(); commit(); });
      this.bindCheck('s-accent', (c) => { p.accentPeak = c; live(); commit(); });
    } else if (id === 'radar') {
      const p = this.doc.params.radar;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-rad-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          p.mode = b.dataset.radMode as typeof p.mode;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'r-poles', min: 1, max: 4, hardMin: 1, hardMax: 6, step: 1 }, (v) => {
        const wasSingle = p.poles === 1;
        p.poles = Math.round(v);
        if (wasSingle !== (p.poles === 1)) {
          this.renderAll();
        } else {
          live();
        }
      }, commit);
      bindSlider(this.inspectorEl, { id: 'r-harm', min: 1, max: 9, hardMin: 1, hardMax: 18, step: 1 }, (v) => { p.harmonics = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-rings', min: 3, max: 28, hardMin: 2, hardMax: 64, step: 1 }, (v) => { p.rings = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-spokes', min: 4, max: 36, hardMin: 2, hardMax: 72, step: 2 }, (v) => { p.spokes = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-offset', min: 0, max: 0.45, hardMin: 0, hardMax: 0.85, step: 0.01, decimals: 2 }, (v) => { p.offset = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-angle', min: 0, max: 360, hardMin: -360, hardMax: 720, step: 1 }, (v) => { p.sweepAngle = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-span', min: 15, max: 240, hardMin: 5, hardMax: 350, step: 1 }, (v) => { p.sweepSpan = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'r-pts', min: 4, max: 18, hardMin: 3, hardMax: 48, step: 1 }, (v) => { p.dataPoints = Math.round(v); live(); }, commit);
      this.bindCheck('r-ticks', (c) => { p.ticks = c; live(); commit(); });
      this.bindCheck('r-accent', (c) => { p.accentSweep = c; live(); commit(); });
    } else if (id === 'vortex') {
      const p = this.doc.params.vortex;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-vor-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          p.mode = b.dataset.vorMode as typeof p.mode;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-vor-ros]').forEach((b) => {
        b.addEventListener('click', () => {
          p.rosetteStyle = b.dataset.vorRos as typeof p.rosetteStyle;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-vor-emb]').forEach((b) => {
        b.addEventListener('click', () => {
          p.emblemStyle = b.dataset.vorEmb as typeof p.emblemStyle;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'v-knotp', min: 2, max: 9, hardMin: 2, hardMax: 12, step: 1 }, (v) => { p.knotP = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-knotq', min: 2, max: 11, hardMin: 2, hardMax: 15, step: 1 }, (v) => { p.knotQ = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-sectors', min: 6, max: 48, hardMin: 4, hardMax: 96, step: 2 }, (v) => { p.sectors = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-tiers', min: 4, max: 24, hardMin: 2, hardMax: 48, step: 1 }, (v) => { p.tiers = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-twist', min: -180, max: 180, hardMin: -540, hardMax: 540, step: 1 }, (v) => { p.twist = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-duty', min: 0.15, max: 0.85, hardMin: 0.05, hardMax: 0.98, step: 0.01, decimals: 2 }, (v) => { p.duty = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-core', min: 0.02, max: 0.52, hardMin: 0.01, hardMax: 0.75, step: 0.01, decimals: 2 }, (v) => { p.coreRatio = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'v-warp', min: -0.8, max: 0.9, hardMin: -1.6, hardMax: 1.6, step: 0.02, decimals: 2 }, (v) => { p.warp = v; live(); }, commit);
      this.bindCheck('v-frame', (c) => { p.stampFrame = c; live(); commit(); });
      this.bindCheck('v-accent', (c) => { p.accentBand = c; live(); commit(); });
    } else if (id === 'trail') {
      const p = this.doc.params.trail;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-tr-spine]').forEach((b) => {
        b.addEventListener('click', () => {
          p.spine = b.dataset.trSpine as typeof p.spine;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-tr-shape]').forEach((b) => {
        b.addEventListener('click', () => {
          p.shape = b.dataset.trShape as typeof p.shape;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-tr-style]').forEach((b) => {
        b.addEventListener('click', () => {
          p.style = b.dataset.trStyle as typeof p.style;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'tr-slices', min: 6, max: 56, hardMin: 3, hardMax: 120, step: 1 }, (v) => { p.slices = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'tr-spread', min: 0.15, max: 1.15, hardMin: 0.08, hardMax: 1.5, step: 0.02, decimals: 2 }, (v) => { p.spread = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'tr-taper', min: -0.85, max: 0.85, hardMin: -0.95, hardMax: 0.95, step: 0.02, decimals: 2 }, (v) => { p.taper = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'tr-twist', min: -360, max: 360, hardMin: -720, hardMax: 720, step: 2 }, (v) => { p.twist = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'tr-ar', min: 0.35, max: 1.85, hardMin: 0.2, hardMax: 3.0, step: 0.02, decimals: 2 }, (v) => { p.aspectRatio = v; live(); }, commit);
      this.bindCheck('tr-accent', (c) => { p.accentLead = c; live(); commit(); });
    } else if (id === 'glyph') {
      const p = this.doc.params.glyph;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-glyph-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          p.mode = b.dataset.glyphMode as typeof p.mode;
          Object.assign(p, GLYPH_MODE_DEFAULTS[p.mode]);
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-glyph-style]').forEach((b) => {
        b.addEventListener('click', () => {
          p.style = b.dataset.glyphStyle as typeof p.style;
          this.renderAll();
          commit();
        });
      });
      bindSlider(this.inspectorEl, { id: 'gl-points', min: 2, max: 36, hardMin: 2, hardMax: 64, step: 1 }, (v) => { p.points = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-inner', min: 0.04, max: 0.95, hardMin: 0.02, hardMax: 0.98, step: 0.01, decimals: 2 }, (v) => { p.inner = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-curve', min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 }, (v) => { p.curve = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-twist', min: -180, max: 180, hardMin: -360, hardMax: 360, step: 0.5, decimals: 1 }, (v) => { p.twist = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-jitter', min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 }, (v) => { p.jitter = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-echoes', min: 2, max: 10, hardMin: 2, hardMax: 16, step: 1 }, (v) => { p.echoes = Math.round(v); live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'gl-grid', min: 1, max: 6, hardMin: 1, hardMax: 8, step: 1 }, (v) => {
        const wasSingle = Math.round(p.gridSize) === 1;
        p.gridSize = Math.round(v);
        // the MIX toggle enables/disables at 1×1, so redraw the inspector when crossing it
        if (wasSingle !== (p.gridSize === 1)) this.renderAll();
        else live();
      }, commit);
      this.bindCheck('gl-mix', (c) => { p.mixModes = c; live(); commit(); });
      this.bindCheck('gl-accent', (c) => { p.accentCore = c; live(); commit(); });
    } else {
      const p = this.doc.params.sigil;
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          p.mode = b.dataset.sigilMode as typeof p.mode;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-sym]').forEach((b) => {
        b.addEventListener('click', () => {
          p.symmetry = b.dataset.sigilSym as typeof p.symmetry;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-stamp]').forEach((b) => {
        b.addEventListener('click', () => {
          p.stampStyle = b.dataset.sigilStamp as typeof p.stampStyle;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-wave]').forEach((b) => {
        b.addEventListener('click', () => {
          p.waveStyle = b.dataset.sigilWave as typeof p.waveStyle;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-tile]').forEach((b) => {
        b.addEventListener('click', () => {
          p.singleTile = b.dataset.sigilTile as typeof p.singleTile;
          this.renderAll();
          commit();
        });
      });
      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-sigil-rot]').forEach((b) => {
        b.addEventListener('click', () => {
          p.singleRot = Number(b.dataset.sigilRot);
          this.renderAll();
          commit();
        });
      });
      const minGrid = p.mode === 'bauhaus-grid' ? 1 : 2;
      bindSlider(this.inspectorEl, { id: 'sg-grid', min: minGrid, max: 7, hardMin: minGrid, hardMax: 12, step: 1 }, (v) => {
        const wasSingle = p.mode === 'bauhaus-grid' && Math.round(p.gridSize) === 1;
        p.gridSize = Math.round(v);
        const nowSingle = p.mode === 'bauhaus-grid' && p.gridSize === 1;
        if (wasSingle !== nowSingle) {
          this.renderAll();
        } else {
          live();
        }
      }, commit);
      bindSlider(this.inspectorEl, { id: 'sg-dens', min: 0.2, max: 0.95, hardMin: 0.1, hardMax: 1.0, step: 0.02, decimals: 2 }, (v) => { p.density = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'sg-round', min: 0, max: 1, hardMin: 0, hardMax: 1, step: 0.02, decimals: 2 }, (v) => { p.roundness = v; live(); }, commit);
      bindSlider(this.inspectorEl, { id: 'sg-gap', min: 0, max: 0.35, hardMin: 0, hardMax: 0.6, step: 0.01, decimals: 2 }, (v) => { p.gap = v; live(); }, commit);
      this.bindCheck('sg-accent', (c) => { p.accentTiles = c; live(); commit(); });
    }
  }

  private bindCheck(id: string, onChange: (checked: boolean) => void): void {
    const el = this.inspectorEl.querySelector<HTMLInputElement>(`#chk-${id}`);
    if (!el) return;
    el.addEventListener('change', () => onChange(el.checked));
  }

  private bindPaletteControls(): void {
    this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-pal]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        const palId = btn.dataset.pal as BenchPaletteId;
        const spec = getBenchPalette(palId);
        if (ev.shiftKey && spec.isCustom) {
          void removeCustomBenchPalette(palId).then(() => {
            if (this.doc.paletteId === palId) {
              const fallback = getBenchPalette('paper-ink');
              this.doc.paletteId = 'paper-ink';
              this.doc.paper = fallback.bg ?? '#EBE7DF';
              this.doc.ink = fallback.tones[0];
              this.doc.spot = fallback.spotInk ?? fallback.tones[1];
            }
            this.renderAll();
            this.pushHistorySnapshot();
            showBenchToast('REMOVED CUSTOM BUS PALETTE');
          });
          return;
        }
        this.doc.paletteId = palId;
        this.doc.useCustomColors = false;
        this.doc.transparentGround = spec.bg === null;
        this.doc.paper = spec.bg ?? (spec.isLightInk ? '#0A0A0A' : '#EBE7DF');
        this.doc.ink = spec.tones[0];
        this.doc.spot = spec.spotInk ?? spec.tones[1];
        this.renderAll();
        this.pushHistorySnapshot();
      });
    });

    this.inspectorEl.querySelector('#btn-del-custom-pal')?.addEventListener('click', () => {
      const id = this.doc.paletteId;
      void removeCustomBenchPalette(id).then(() => {
        const fallback = getBenchPalette('paper-ink');
        this.doc.paletteId = 'paper-ink';
        this.doc.paper = fallback.bg ?? '#EBE7DF';
        this.doc.ink = fallback.tones[0];
        this.doc.spot = fallback.spotInk ?? fallback.tones[1];
        this.renderAll();
        this.pushHistorySnapshot();
        showBenchToast('REMOVED CUSTOM BUS PALETTE');
      });
    });

    this.bindCheck('alpha-ground', (checked) => {
      this.doc.transparentGround = checked;
      this.renderAll();
      this.pushHistorySnapshot();
    });

    const bindColor = (sel: string, key: 'paper' | 'ink' | 'spot') => {
      const inp = this.inspectorEl.querySelector<HTMLInputElement>(sel);
      if (!inp) return;
      inp.addEventListener('input', () => {
        if (!this.doc.useCustomColors) {
          const cur = this.lastBuild.colors;
          this.doc.paper = cur.paperSolid;
          this.doc.ink = cur.ink;
          this.doc.spot = cur.spot;
          this.doc.useCustomColors = true;
        }
        this.doc[key] = inp.value;
        if (key === 'paper') this.doc.transparentGround = false;
        this.renderSvgOnly();
      });
      inp.addEventListener('change', () => {
        this.renderAll();
        this.pushHistorySnapshot();
      });
    };

    bindColor('#clr-paper', 'paper');
    bindColor('#clr-ink', 'ink');
    bindColor('#clr-spot', 'spot');
  }

  private bindPlateControls(): void {
    this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.doc.aspect = btn.dataset.aspect as AspectPresetId;
        this.renderAll();
        this.pushHistorySnapshot();
      });
    });

    this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-frame]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.doc.frameStyle = btn.dataset.frame as PlateFrameStyle;
        this.renderAll();
        this.pushHistorySnapshot();
      });
    });

    const live = () => this.renderSvgOnly();
    const commit = () => this.pushHistorySnapshot();
    bindSlider(this.inspectorEl, { id: 'p-stroke', min: 0.6, max: 5.5, hardMin: 0.3, hardMax: 16, step: 0.1, decimals: 1 }, (v) => { this.doc.strokeWidth = v; live(); }, commit);
    bindSlider(this.inspectorEl, { id: 'p-scale', min: 0.55, max: 1.35, hardMin: 0.25, hardMax: 2.2, step: 0.02, decimals: 2 }, (v) => { this.doc.scale = v; live(); }, commit);
    bindSlider(this.inspectorEl, { id: 'p-pad', min: 20, max: 150, hardMin: 0, hardMax: 240, step: 2 }, (v) => { this.doc.padding = v; live(); }, commit);
  }

  private bindRecipeControls(): void {
    this.inspectorEl.querySelector('#btn-save-json')?.addEventListener('click', () => this.saveRecipe());

    this.inspectorEl.querySelector('#btn-load-json')?.addEventListener('click', () => {
      this.recipeFileInput.click();
    });

    this.inspectorEl.querySelector('#geo-insp-sendto-slot')?.replaceWith(
      createBenchSendToMenu({
        currentApp: 'geometer',
        kind: 'plate-image',
        label: 'SEND PLATE TO ▾',
        buttonClassName: 'action-btn signal',
        onSelectTarget: (targetApp) => void this.pushToSibling(targetApp),
      })
    );
    this.inspectorEl.querySelector('#btn-ref-toggle')?.addEventListener('click', () => {
      if (!this.refUnderlay) return;
      this.refUnderlay.visible = !this.refUnderlay.visible;
      this.renderAll();
    });
    this.inspectorEl.querySelector('#btn-ref-clear')?.addEventListener('click', () => {
      if (this.refUnderlay?.url.startsWith('blob:')) {
        URL.revokeObjectURL(this.refUnderlay.url);
      }
      const restoreGround = this.refUnderlay?.prevTransparentGround;
      this.refUnderlay = null;
      if (restoreGround === false && this.doc.transparentGround) {
        this.doc.transparentGround = false;
        this.pushHistorySnapshot();
      }
      this.renderAll();
    });

    const trayHost = this.inspectorEl.querySelector<HTMLElement>('#geo-bench-tray');
    if (trayHost) {
      this.trayHandle = mountBenchTransferTray(trayHost, {
        currentApp: 'geometer',
        limit: 6,
        useLabel: 'UNDERLAY',
        filter: (a) => Boolean(a.hasBlob),
        onSelectAsset: (asset) => this.applyIncomingBenchAsset(asset),
      });
    }
  }

  private async importRecipeFile(file: File): Promise<void> {
    let next: GeometerDocument | null = null;
    try {
      next = normalizeGeometerDoc(JSON.parse(await file.text()));
    } catch {
      showBenchToast('FAILED TO PARSE RECIPE .JSON', { tone: 'warn' });
      return;
    }
    if (!next) {
      showBenchToast('INVALID GEOMETER RECIPE', { tone: 'warn' });
      return;
    }
    this.doc = next;
    this.renderAll();
    this.pushHistorySnapshot();
    showBenchToast(`LOADED ${file.name.toUpperCase()}`, { tone: 'signal' });
  }

  private saveRecipe(): void {
    const slug = `${this.doc.activeGenerator}-${this.doc.seed.toLowerCase()}`;
    downloadTextFile(`geometer-${slug}.json`, JSON.stringify(cloneDoc(this.doc), null, 2), 'application/json');
    showBenchToast('SAVED RECIPE .JSON', { tone: 'signal' });
  }

  private async handleCopySvg(): Promise<void> {
    const ok = await copyTextToClipboard(await embedFontsInSvg(this.lastBuild.svg));
    showBenchToast(ok ? 'COPIED SVG TO CLIPBOARD' : 'CLIPBOARD UNAVAILABLE', {
      tone: ok ? 'signal' : 'warn',
    });
  }

  private async handleDownloadSvg(): Promise<void> {
    const slug = `${this.doc.activeGenerator}-${this.doc.seed.toLowerCase()}`;
    const svg = await embedFontsInSvg(this.lastBuild.svg);
    downloadTextFile(`geometer-${slug}.svg`, svg, 'image/svg+xml;charset=utf-8');
    showBenchToast(`EXPORTED geometer-${slug}.svg`, { tone: 'signal' });
  }

  private async exportPack(docs: GeometerDocument[], includePng: boolean): Promise<void> {
    try {
      const pack = await buildGeometerPack(docs, {
        pngScale: this.pngScale,
        includePng,
        onProgress: (done, total) => this.sheet?.setExportProgress(done, total),
      });
      downloadBlob(pack.fileName, new Blob([pack.bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      showBenchToast(`EXPORTED ${pack.plateCount}-PLATE PACK · CC0`, { tone: 'signal' });
    } catch {
      showBenchToast('PACK EXPORT FAILED', { tone: 'warn' });
    }
  }

  private async handleDownloadPng(): Promise<void> {
    try {
      const build = this.lastBuild;
      const blob = await renderSvgToPngBlob(
        await embedFontsInSvg(build.svg),
        build.width,
        build.height,
        this.pngScale
      );
      const slug = `${this.doc.activeGenerator}-${this.doc.seed.toLowerCase()}-${this.pngScale}x`;
      downloadBlob(`geometer-${slug}.png`, blob);
      showBenchToast(`EXPORTED ${this.pngScale}× PNG`, { tone: 'signal' });
    } catch {
      showBenchToast('PNG EXPORT FAILED', { tone: 'warn' });
    }
  }

  private async initBenchHandoff(): Promise<void> {
    this.busController = createStudioBusController({
      appId: 'geometer',
      onReceiveAsset: (asset) => this.applyIncomingBenchAsset(asset),
    });
    await this.busController.init();
  }

  private applyIncomingBenchAsset(asset: BenchAsset): void {
    if (asset.formatId && asset.formatId !== 'custom' && ASPECT_SPECS.some((a) => a.id === asset.formatId)) {
      this.doc.aspect = asset.formatId;
    }
    if (asset.paletteId && !this.doc.useCustomColors) {
      const spec = getBenchPalette(asset.paletteId);
      this.doc.paletteId = asset.paletteId;
      this.doc.paper = spec.bg ?? (spec.isLightInk ? '#0A0A0A' : '#EBE7DF');
      this.doc.ink = spec.tones[0];
      this.doc.spot = spec.spotInk ?? spec.tones[1];
    }

    if (asset.blob) {
      const prevTransparentGround = this.refUnderlay
        ? this.refUnderlay.prevTransparentGround
        : this.doc.transparentGround;
      if (this.refUnderlay?.url.startsWith('blob:')) {
        URL.revokeObjectURL(this.refUnderlay.url);
      }
      this.refUnderlay = {
        url: URL.createObjectURL(asset.blob),
        label: asset.label,
        visible: true,
        opacity: 0.42,
        prevTransparentGround,
      };
      this.doc.transparentGround = true;
      this.openSections.recipe = true;
      this.renderAll();
      showBenchToast(`LOADED "${asset.label}" AS REFERENCE UNDERLAY`, { tone: 'signal' });
    }
  }

  private async pushToSibling(target: BenchAppId): Promise<void> {
    // Claim the tab before the font-embedding await, or popup blockers eat it.
    const tab = reserveStudioWindow(target);
    try {
      const build = this.lastBuild;
      const svg = await embedFontsInSvg(build.svg);
      const svgBlob = new Blob([svg], { type: 'image/svg+xml' });
      const label = `GEO ${build.metaLabel} (${this.doc.seed})`;
      const expectReturn = target === 'mimeographist';

      await this.busController.sendToStudio(
        target,
        {
          kind: 'plate-image',
          label,
          blob: svgBlob,
          mimeType: 'image/svg+xml',
          width: build.width,
          height: build.height,
          ...(this.doc.aspect !== '3:4' ? { formatId: this.doc.aspect } : {}),
          paletteId: this.doc.paletteId,
          hasAlpha: build.colors.paper === null,
          recipe: { app: 'geometer', payload: JSON.stringify(this.doc) },
          meta: {
            generator: this.doc.activeGenerator,
            seed: this.doc.seed,
          },
        },
        { openTab: true, expectReturn, reservedWindow: tab }
      );
      showBenchToast(`SENT "${label}" TO ${target.toUpperCase()} ↗`, { tone: 'signal' });
    } catch {
      cancelReservedStudioWindow(tab);
      showBenchToast('TRANSFER BUS HANDOFF FAILED', { tone: 'warn' });
    }
  }
}
