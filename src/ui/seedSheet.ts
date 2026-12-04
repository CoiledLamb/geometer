import { buildGeometerSvg } from '../engine/renderer';
import { randomGeoSeed, shuffleActiveGenerator } from '../engine/presets';
import { GENERATOR_LIST, type GeometerDocument } from '../types';

/**
 * 'remix' reshuffles params per cell (like SHUFFLE). 'near' keeps the current modes and toggles
 * and moves each number a third of the way toward a shuffled value, so cells read as cousins of
 * the plate. (A plain seed swap was tried and dropped: in several generators, vortex above all,
 * the seed barely changes the geometry.)
 */
export type SeedSheetVary = 'remix' | 'near';

const NEAR_AMOUNT = 0.35;

/** 'svg-png' = SVG + PNG per plate; 'svg' = vectors only (much smaller, much faster). */
export type PackFormat = 'svg-png' | 'svg';

export const SEED_SHEET_COUNTS = [12, 24, 48] as const;
export type SeedSheetCount = (typeof SEED_SHEET_COUNTS)[number];

export interface SeedSheetOptions {
  /** Called when a cell is picked; receives a standalone copy of that variant's document. */
  onPick: (variant: GeometerDocument, opts: { keepOpen: boolean }) => void;
  onOpenChange?: (open: boolean) => void;
  /** Export these plates as a pack: the kept ones, or every cell on the sheet when nothing is kept. */
  onExport?: (docs: GeometerDocument[], format: PackFormat) => void | Promise<void>;
}

const CELLS_PER_FRAME = 4;
const REFRESH_DEBOUNCE_MS = 140;

function cloneDoc(doc: GeometerDocument): GeometerDocument {
  return JSON.parse(JSON.stringify(doc)) as GeometerDocument;
}

// same rule as the main stage, so a cell's alpha checker matches the artboard's
function isDarkHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5;
}

/**
 * A grid of variants of the current document, overlaid on the stage. Each cell is a
 * deterministic function of (current doc, cell seed, vary mode), so editing params or
 * palette while the sheet is open re-renders the same seeds live.
 */
export class SeedSheet {
  private readonly el: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly opts: SeedSheetOptions;

  private open = false;
  private vary: SeedSheetVary = 'remix';
  private count: SeedSheetCount = 24;
  private seeds: string[] = [];
  private base: GeometerDocument | null = null;
  private variants: GeometerDocument[] = [];
  private urls: string[] = [];
  private renderToken = 0;
  private refreshTimer: number | null = null;
  /** Kept plates, frozen as they looked when kept; survives rerolls and generator switches. */
  private kept = new Map<string, GeometerDocument>();
  private exporting = false;
  private format: PackFormat = 'svg-png';
  private readonly keptEl: HTMLElement;
  private readonly exportBtn: HTMLButtonElement;
  private readonly clearBtn: HTMLButtonElement;

  constructor(host: HTMLElement, opts: SeedSheetOptions) {
    this.opts = opts;
    this.el = document.createElement('section');
    this.el.className = 'geo-sheet';
    this.el.hidden = true;
    this.el.setAttribute('aria-label', 'Seed sheet');
    this.el.innerHTML = `
      <div class="geo-sheet-bar">
        <span class="geo-sheet-title" id="geo-sheet-title">SEED SHEET</span>
        <div class="geo-sheet-controls">
          <div class="geo-seg" role="group" aria-label="What varies per cell">
            <button type="button" class="geo-seg-btn" data-vary="remix" title="Each cell reshuffles params, like SHUFFLE">REMIX</button>
            <button type="button" class="geo-seg-btn" data-vary="near" title="Variations close to the current plate: same modes and toggles, numbers nudged">NEAR</button>
          </div>
          <div class="geo-seg" role="group" aria-label="Cells">
            ${SEED_SHEET_COUNTS.map(
              (n) => `<button type="button" class="geo-seg-btn" data-count="${n}">${n}</button>`
            ).join('')}
          </div>
          <button type="button" class="tb-btn" data-act="reroll" title="New batch of seeds (R)">REROLL [R]</button>
          <button type="button" class="tb-btn" data-act="close" title="Back to the plate (S / Esc)">CLOSE [S]</button>
        </div>
      </div>
      <div class="geo-sheet-grid" role="list"></div>
      <div class="geo-sheet-foot">
        <p class="geo-sheet-hint">CLICK = USE · SHIFT+CLICK = USE, STAY HERE · ＋ = KEEP FOR PACK (SURVIVES REROLL)</p>
        <div class="geo-sheet-pack">
          <span class="geo-sheet-kept" data-role="kept"></span>
          <div class="geo-seg" role="group" aria-label="Pack contents">
            <button type="button" class="geo-seg-btn" data-format="svg-png" title="SVG + PNG for every plate">SVG+PNG</button>
            <button type="button" class="geo-seg-btn" data-format="svg" title="Vectors only: smaller and faster">SVG ONLY</button>
          </div>
          <button type="button" class="tb-btn" data-act="clear-kept" title="Forget every kept plate">CLEAR</button>
          <button type="button" class="tb-btn handoff" data-act="export" title="Zip of SVG + PNG + recipes + contact sheet, CC0">EXPORT PACK</button>
        </div>
      </div>
    `;
    this.gridEl = this.el.querySelector('.geo-sheet-grid')!;
    this.titleEl = this.el.querySelector('#geo-sheet-title')!;
    this.keptEl = this.el.querySelector('[data-role="kept"]')!;
    this.exportBtn = this.el.querySelector('[data-act="export"]')!;
    this.clearBtn = this.el.querySelector('[data-act="clear-kept"]')!;
    host.appendChild(this.el);
    // the sheet sits inside the stage; keep its scrolling and clicks away from the plate's pan/zoom
    for (const type of ['wheel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      this.el.addEventListener(type, (ev) => ev.stopPropagation());
    }

    this.el.querySelectorAll<HTMLButtonElement>('[data-vary]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.vary = btn.dataset.vary as SeedSheetVary;
        this.syncControls();
        this.rebuild();
      })
    );
    this.el.querySelectorAll<HTMLButtonElement>('[data-count]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.count = Number(btn.dataset.count) as SeedSheetCount;
        this.topUpSeeds();
        this.syncControls();
        this.rebuild();
      })
    );
    this.el.querySelector('[data-act="reroll"]')!.addEventListener('click', () => this.reroll());
    this.el.querySelector('[data-act="close"]')!.addEventListener('click', () => this.setOpen(false));

    this.clearBtn.addEventListener('click', () => {
      this.kept.clear();
      this.syncKeepMarks();
    });
    this.exportBtn.addEventListener('click', () => void this.exportPack());
    this.el.querySelectorAll<HTMLButtonElement>('[data-format]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.format = btn.dataset.format as PackFormat;
        this.syncControls();
      })
    );

    this.gridEl.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      const cell = target.closest<HTMLElement>('.geo-sheet-cell');
      if (!cell) return;
      const variant = this.variants[Number(cell.dataset.index)];
      if (!variant) return;
      if (target.closest('.geo-sheet-keep')) {
        const key = this.keyOf(variant);
        if (this.kept.has(key)) this.kept.delete(key);
        else this.kept.set(key, cloneDoc(variant));
        this.syncKeepMarks();
        return;
      }
      if (target.closest('.geo-sheet-pick')) this.opts.onPick(cloneDoc(variant), { keepOpen: ev.shiftKey });
    });

    this.syncControls();
    this.syncKeepMarks();
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean, doc?: GeometerDocument): void {
    if (open === this.open) return;
    this.open = open;
    this.el.hidden = !open;
    if (open) {
      if (doc) this.base = cloneDoc(doc);
      if (this.seeds.length === 0) this.reseed();
      this.rebuild();
      this.gridEl.scrollTop = 0;
    } else {
      this.renderToken++;
      this.cancelRefresh();
      this.releaseUrls();
      this.gridEl.replaceChildren();
    }
    this.opts.onOpenChange?.(open);
  }

  toggle(doc: GeometerDocument): void {
    this.setOpen(!this.open, doc);
  }

  /** New random seeds for every cell. */
  reroll(): void {
    this.reseed();
    this.rebuild();
  }

  /** The document changed (param edit, palette, generator switch): redraw the same seeds. */
  refresh(doc: GeometerDocument): void {
    if (!this.open) return;
    this.base = cloneDoc(doc);
    this.cancelRefresh();
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      this.rebuild();
    }, REFRESH_DEBOUNCE_MS);
  }

  destroy(): void {
    this.setOpen(false);
    this.el.remove();
  }

  getKeptCount(): number {
    return this.kept.size;
  }

  private keyOf(doc: GeometerDocument): string {
    return `${doc.activeGenerator}:${this.vary}:${doc.seed}`;
  }

  private syncKeepMarks(): void {
    this.gridEl.querySelectorAll<HTMLElement>('.geo-sheet-cell').forEach((cell) => {
      const v = this.variants[Number(cell.dataset.index)];
      const on = Boolean(v && this.kept.has(this.keyOf(v)));
      cell.classList.toggle('is-kept', on);
      const btn = cell.querySelector<HTMLButtonElement>('.geo-sheet-keep');
      if (btn) {
        btn.textContent = on ? '✓' : '＋';
        btn.setAttribute('aria-pressed', String(on));
        btn.title = on ? 'Kept for the pack (click to drop)' : 'Keep for the pack';
      }
    });
    const n = this.kept.size;
    this.keptEl.textContent = n > 0 ? `KEPT ${n}` : 'NOTHING KEPT · EXPORTS ALL CELLS';
    this.clearBtn.disabled = n === 0 || this.exporting;
    this.exportBtn.disabled = this.exporting;
    if (!this.exporting) this.exportBtn.textContent = `EXPORT PACK (${n > 0 ? n : this.count})`;
  }

  private async exportPack(): Promise<void> {
    if (this.exporting || !this.opts.onExport) return;
    const docs = this.kept.size > 0 ? [...this.kept.values()] : this.variants.filter(Boolean);
    if (docs.length === 0) return;
    this.exporting = true;
    this.syncKeepMarks();
    try {
      await this.opts.onExport(docs.map(cloneDoc), this.format);
    } finally {
      this.exporting = false;
      this.syncKeepMarks();
    }
  }

  /** Lets the host show progress on the export button while a pack builds. */
  setExportProgress(done: number, total: number): void {
    if (this.exporting) this.exportBtn.textContent = `PACKING ${done}/${total}`;
  }

  private reseed(): void {
    const seen = new Set<string>();
    this.seeds = [];
    this.topUpSeeds(seen);
  }

  private topUpSeeds(seen = new Set(this.seeds)): void {
    while (this.seeds.length < SEED_SHEET_COUNTS[SEED_SHEET_COUNTS.length - 1]) {
      const s = randomGeoSeed();
      if (seen.has(s)) continue;
      seen.add(s);
      this.seeds.push(s);
    }
  }

  private cancelRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private releaseUrls(): void {
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
  }

  private makeVariant(seed: string): GeometerDocument {
    const v = cloneDoc(this.base!);
    if (this.vary === 'remix') {
      shuffleActiveGenerator(v, seed);
      return v;
    }
    // shuffle ranges are valid ranges, so blending toward one stays in bounds
    const target = cloneDoc(this.base!);
    shuffleActiveGenerator(target, seed);
    const gen = v.activeGenerator;
    const mine = v.params[gen] as unknown as Record<string, unknown>;
    const theirs = target.params[gen] as unknown as Record<string, unknown>;
    for (const [key, a] of Object.entries(mine)) {
      const b = theirs[key];
      if (typeof a !== 'number' || typeof b !== 'number') continue;
      const mixed = a + (b - a) * NEAR_AMOUNT;
      mine[key] = Number.isInteger(a) && Number.isInteger(b) ? Math.round(mixed) : Math.round(mixed * 100) / 100;
    }
    v.seed = seed;
    return v;
  }

  private syncControls(): void {
    this.el.querySelectorAll<HTMLButtonElement>('[data-vary]').forEach((b) => {
      const on = b.dataset.vary === this.vary;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-format]').forEach((b) => {
      const on = b.dataset.format === this.format;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-count]').forEach((b) => {
      const on = Number(b.dataset.count) === this.count;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  /** Re-renders every cell. Rendering is chunked across frames so 48 meshes don't freeze the tab. */
  private rebuild(): void {
    if (!this.open || !this.base) return;
    const token = ++this.renderToken;
    const base = this.base;
    const gen = GENERATOR_LIST.find((g) => g.id === base.activeGenerator)!;
    this.titleEl.textContent = `SEED SHEET · ${gen.code} ${gen.label} · ${this.count}`;
    if (!this.exporting) this.exportBtn.textContent = `EXPORT PACK (${this.kept.size || this.count})`;

    const seeds = this.seeds.slice(0, this.count);
    this.variants = new Array(seeds.length);
    const oldUrls = this.urls;
    this.urls = [];

    // Reuse cells when the count didn't change, so a live edit doesn't flash the grid.
    let cells = Array.from(this.gridEl.children) as HTMLElement[];
    if (cells.length !== seeds.length) {
      this.gridEl.replaceChildren();
      cells = seeds.map((_, i) => {
        const cell = document.createElement('div');
        cell.className = 'geo-sheet-cell is-pending';
        cell.dataset.index = String(i);
        cell.setAttribute('role', 'listitem');
        cell.innerHTML = `
          <button type="button" class="geo-sheet-pick"><span class="geo-sheet-thumb"><img alt="" decoding="async" /></span><span class="geo-sheet-seed"></span></button>
          <button type="button" class="geo-sheet-keep" aria-pressed="false">＋</button>`;
        this.gridEl.appendChild(cell);
        return cell;
      });
    }

    let i = 0;
    const step = () => {
      if (token !== this.renderToken) return;
      const end = Math.min(i + CELLS_PER_FRAME, seeds.length);
      for (; i < end; i++) {
        const variant = this.makeVariant(seeds[i]);
        this.variants[i] = variant;
        const built = buildGeometerSvg(variant);
        const url = URL.createObjectURL(new Blob([built.svg], { type: 'image/svg+xml' }));
        this.urls.push(url);

        const cell = cells[i];
        const thumb = cell.querySelector<HTMLElement>('.geo-sheet-thumb')!;
        thumb.style.aspectRatio = `${built.width} / ${built.height}`;
        const alpha = built.colors.paper === null;
        thumb.classList.toggle('is-alpha', alpha);
        thumb.classList.toggle('alpha-light-check', alpha && isDarkHex(built.colors.ink));
        cell.querySelector('img')!.src = url;
        cell.querySelector('.geo-sheet-seed')!.textContent = variant.seed;
        const pick = cell.querySelector<HTMLButtonElement>('.geo-sheet-pick')!;
        pick.title = `Use ${variant.seed} (${built.metaLabel})`;
        pick.setAttribute('aria-label', `Use variant ${variant.seed}`);
        cell.classList.remove('is-pending');
      }
      this.syncKeepMarks();
      if (i < seeds.length) {
        requestAnimationFrame(step);
      } else {
        for (const u of oldUrls) URL.revokeObjectURL(u);
      }
    };
    // Old thumbnails stay visible until each cell is replaced, then get released at the end.
    requestAnimationFrame(step);
  }
}
