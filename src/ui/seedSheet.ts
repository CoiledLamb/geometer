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

export const SEED_SHEET_COUNTS = [12, 24, 48] as const;
export type SeedSheetCount = (typeof SEED_SHEET_COUNTS)[number];

export interface SeedSheetOptions {
  /** Called when a cell is picked; receives a standalone copy of that variant's document. */
  onPick: (variant: GeometerDocument, opts: { keepOpen: boolean }) => void;
  onOpenChange?: (open: boolean) => void;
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
      <p class="geo-sheet-hint">CLICK A CELL TO USE IT · SHIFT+CLICK KEEPS THE SHEET OPEN · EDITS IN THE INSPECTOR APPLY TO EVERY CELL</p>
    `;
    this.gridEl = this.el.querySelector('.geo-sheet-grid')!;
    this.titleEl = this.el.querySelector('#geo-sheet-title')!;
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

    this.gridEl.addEventListener('click', (ev) => {
      const cell = (ev.target as HTMLElement).closest<HTMLButtonElement>('.geo-sheet-cell');
      if (!cell) return;
      const variant = this.variants[Number(cell.dataset.index)];
      if (variant) this.opts.onPick(cloneDoc(variant), { keepOpen: ev.shiftKey });
    });

    this.syncControls();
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

    const seeds = this.seeds.slice(0, this.count);
    this.variants = new Array(seeds.length);
    const oldUrls = this.urls;
    this.urls = [];

    // Reuse cells when the count didn't change, so a live edit doesn't flash the grid.
    let cells = Array.from(this.gridEl.children) as HTMLButtonElement[];
    if (cells.length !== seeds.length) {
      this.gridEl.replaceChildren();
      cells = seeds.map((_, i) => {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'geo-sheet-cell is-pending';
        cell.dataset.index = String(i);
        cell.setAttribute('role', 'listitem');
        cell.innerHTML = `<span class="geo-sheet-thumb"><img alt="" decoding="async" /></span><span class="geo-sheet-seed"></span>`;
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
        cell.title = `Use ${variant.seed} (${built.metaLabel})`;
        cell.setAttribute('aria-label', `Use variant ${variant.seed}`);
        cell.classList.remove('is-pending');
      }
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
