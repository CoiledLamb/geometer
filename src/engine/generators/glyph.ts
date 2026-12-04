import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, GlyphParams } from '../../types';
import { clamp, DEG, f, GeneratorContext, lerp, type Vec2 } from '../math';

export type GlyphMode = GlyphParams['mode'];

/** Where each mode looks like itself; switching modes in the inspector snaps to these. */
export const GLYPH_MODE_DEFAULTS: Record<GlyphMode, { points: number; inner: number }> = {
  sparkle: { points: 4, inner: 0.3 },
  star: { points: 5, inner: 0.45 },
  burst: { points: 24, inner: 0.78 },
  asterisk: { points: 6, inner: 0.6 },
  flower: { points: 8, inner: 0.5 },
  pinwheel: { points: 4, inner: 0.7 },
  orbit: { points: 3, inner: 0.32 },
  cluster: { points: 4, inner: 0.3 },
};

export const GLYPH_MODES: GlyphMode[] = [
  'sparkle',
  'star',
  'burst',
  'asterisk',
  'flower',
  'pinwheel',
  'orbit',
  'cluster',
];

/** One glyph's shape knobs, after per-cell variation has been applied. */
interface GlyphShape {
  mode: GlyphMode;
  points: number;
  inner: number;
  curve: number;
  rot: number; // radians
  jitter: number;
  /** CLUSTER only: false draws just the hero (echo rings shouldn't multiply the satellites). */
  satellites?: boolean;
}

const polar = (cx: number, cy: number, r: number, a: number): Vec2 => ({
  x: cx + Math.cos(a) * r,
  y: cy + Math.sin(a) * r,
});

const P = (v: Vec2) => `${f(v.x)} ${f(v.y)}`;

/** Closed outline path(s) for one glyph centered on (cx, cy) with outer radius R. */
function glyphPaths(s: GlyphShape, cx: number, cy: number, R: number, rng: PRNG): string[] {
  const n = Math.max(2, Math.round(s.points));
  const step = (Math.PI * 2) / n;
  const a0 = s.rot - Math.PI / 2;

  switch (s.mode) {
    case 'sparkle': {
      // tips joined by quadratic curves pulled toward the center: the classic Y2K twinkle
      const ctrlR = R * lerp(0.42, 0.02, s.curve) * (0.35 + s.inner);
      let d = '';
      for (let i = 0; i < n; i++) {
        const tip = polar(cx, cy, R, a0 + i * step);
        const next = polar(cx, cy, R, a0 + (i + 1) * step);
        const ctrl = polar(cx, cy, ctrlR, a0 + (i + 0.5) * step);
        d += i === 0 ? `M${P(tip)}` : '';
        d += `Q${P(ctrl)} ${P(next)}`;
      }
      return [`${d}Z`];
    }

    case 'star':
    case 'burst': {
      const verts: Vec2[] = [];
      const innerR = R * clamp(s.inner, 0.04, 0.96);
      for (let i = 0; i < n * 2; i++) {
        const outer = i % 2 === 0;
        const j = s.mode === 'burst' ? s.jitter : s.jitter * 0.25;
        const r = outer ? R * (1 - j * 0.45 * rng.next()) : innerR * (1 - j * 0.3 * rng.next());
        const a = a0 + (i * step) / 2 + (s.mode === 'burst' ? (rng.next() - 0.5) * step * 0.35 * j : 0);
        verts.push(polar(cx, cy, r, a));
      }
      if (s.curve <= 0.02) return [`M${verts.map(P).join('L')}Z`];
      // round the inner corners: each inner vertex becomes a curve between its neighbours' midpoints
      let d = '';
      for (let i = 0; i < verts.length; i++) {
        const prev = verts[(i - 1 + verts.length) % verts.length];
        const cur = verts[i];
        const next = verts[(i + 1) % verts.length];
        const t = s.curve * 0.5;
        const inPt = { x: lerp(cur.x, prev.x, t), y: lerp(cur.y, prev.y, t) };
        const outPt = { x: lerp(cur.x, next.x, t), y: lerp(cur.y, next.y, t) };
        d += `${i === 0 ? 'M' : 'L'}${P(inPt)}Q${P(cur)} ${P(outPt)}`;
      }
      return [`${d}Z`];
    }

    case 'asterisk': {
      // n bars from the center, outlined as ONE polygon so outline mode has no inner seams
      const half = R * lerp(0.05, 0.3, s.inner) * Math.min(1, 3 / n + 0.35);
      const notch = half / Math.max(0.12, Math.sin(step / 2));
      const roundTip = s.curve > 0.02;
      let d = '';
      for (let i = 0; i < n; i++) {
        const a = a0 + i * step;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const px = -uy;
        const py = ux;
        const corner = polar(cx, cy, notch, a - step / 2);
        const tipLen = R - (roundTip ? half * s.curve : 0);
        const l = { x: cx + ux * tipLen - px * half, y: cy + uy * tipLen - py * half };
        const r = { x: cx + ux * tipLen + px * half, y: cy + uy * tipLen + py * half };
        d += `${i === 0 ? 'M' : 'L'}${P(corner)}L${P(l)}`;
        if (roundTip) {
          // half-ellipse cap: x-axis along the ray (how far it bulges), y-axis across it
          d += `A${f(Math.max(0.01, half * s.curve))} ${f(half)} ${f(a / DEG)} 0 1 ${P(r)}`;
        } else {
          d += `L${P(r)}`;
        }
      }
      return [`${d}Z`];
    }

    case 'flower': {
      const width = R * lerp(0.12, 0.62, s.inner) * Math.min(1, 6 / n + 0.25);
      const hub = R * 0.08;
      const out: string[] = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + i * step;
        const base = polar(cx, cy, hub, a);
        const tip = polar(cx, cy, R, a);
        const sideA = polar(cx, cy, R * lerp(0.45, 0.7, s.curve), a);
        const px = -Math.sin(a) * width;
        const py = Math.cos(a) * width;
        const c1 = { x: sideA.x + px, y: sideA.y + py };
        const c2 = { x: sideA.x - px, y: sideA.y - py };
        const tipPull = lerp(0.2, 0.75, s.curve);
        const t1 = { x: lerp(c1.x, tip.x, tipPull), y: lerp(c1.y, tip.y, tipPull) };
        const t2 = { x: lerp(c2.x, tip.x, tipPull), y: lerp(c2.y, tip.y, tipPull) };
        out.push(`M${P(base)}C${P(c1)} ${P(t1)} ${P(tip)}C${P(t2)} ${P(c2)} ${P(base)}Z`);
      }
      return out;
    }

    case 'pinwheel': {
      const out: string[] = [];
      const sweep = step * lerp(0.25, 0.95, s.inner);
      for (let i = 0; i < n; i++) {
        const a = a0 + i * step;
        const tip = polar(cx, cy, R, a);
        const back = polar(cx, cy, R * lerp(0.35, 0.8, s.curve), a + sweep);
        const ctrl = polar(cx, cy, R * 1.02, a + sweep * 0.55);
        out.push(`M${f(cx)} ${f(cy)}L${P(tip)}Q${P(ctrl)} ${P(back)}Z`);
      }
      return out;
    }

    case 'orbit': {
      // atom: n ellipses through the center, plus a nucleus
      const ry = R * lerp(0.12, 0.6, s.inner);
      const out: string[] = [];
      const k = Math.min(n, 8);
      for (let i = 0; i < k; i++) {
        const a = s.rot + (i * Math.PI) / k;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const p1 = { x: cx + ca * R, y: cy + sa * R };
        const p2 = { x: cx - ca * R, y: cy - sa * R };
        out.push(
          `M${P(p1)}A${f(R)} ${f(ry)} ${f(a / DEG)} 1 1 ${P(p2)}A${f(R)} ${f(ry)} ${f(a / DEG)} 1 1 ${P(p1)}Z`
        );
      }
      return out;
    }

    case 'cluster': {
      // a hero sparkle plus 1–3 smaller ones sitting in the gaps BETWEEN its tips, so they
      // never touch it or each other (the old free scatter of up to 8 read as busy)
      const out = glyphPaths({ ...s, mode: 'sparkle', points: 4 }, cx, cy, R * 0.66, rng);
      if (s.satellites === false) return out;
      const sats = 1 + Math.round(s.jitter * 2);
      const slots = [0, 1, 2, 3].sort(() => rng.next() - 0.5).slice(0, sats);
      slots.forEach((slot, i) => {
        const a = a0 + Math.PI / 4 + slot * (Math.PI / 2) + rng.range(-0.12, 0.12);
        const sr = R * (i === 0 ? rng.range(0.24, 0.3) : rng.range(0.14, 0.2));
        const pos = polar(cx, cy, R * 0.74, a);
        out.push(...glyphPaths({ ...s, mode: 'sparkle', points: 4 }, pos.x, pos.y, sr, rng));
      });
      return out;
    }
  }
}

/** Mode-specific default line style: some glyphs read as strokes even in "solid". */
function isStrokeMode(mode: GlyphMode): boolean {
  return mode === 'orbit';
}

export function generateGlyph(params: GlyphParams, ctx: GeneratorContext): GeneratedLayers {
  const rng = new PRNG(`glyph:${ctx.seed}`);
  const { colors } = ctx;
  const sw = ctx.strokeWidth;
  const primary: string[] = [];
  const accent: string[] = [];
  const grid: string[] = [];
  const reticle: string[] = [];

  const g = clamp(Math.round(params.gridSize), 1, 6);
  const boxW = ctx.innerW;
  const boxH = ctx.innerH;
  const cell = Math.min(boxW / g, boxH / g);
  const x0 = ctx.cx - (cell * g) / 2;
  const y0 = ctx.cy - (cell * g) / 2;
  // icon sheets get a wider gutter: marks read as a set instead of a pattern
  const R = cell * (g === 1 ? 0.46 : 0.36);

  const echoes = params.style === 'echo' ? clamp(Math.round(params.echoes), 2, 10) : 1;

  for (let row = 0; row < g; row++) {
    for (let col = 0; col < g; col++) {
      const cellRng = rng.fork(`cell:${row}:${col}`);
      const cx = x0 + (col + 0.5) * cell;
      const cy = y0 + (row + 0.5) * cell;
      // in a grid, every cell is a sibling: same family, its own points/pinch/turn (more with jitter)
      const v = g === 1 ? 0 : 0.35 + params.jitter * 0.65;
      const shape: GlyphShape = {
        // CLUSTER is already several marks; mixed into a sheet it turns to noise, so MIX skips it
        mode: g > 1 && params.mixModes ? cellRng.pick(GLYPH_MODES.filter((m) => m !== 'cluster')) : params.mode,
        points:
          g === 1
            ? params.points
            : clamp(Math.round(params.points + cellRng.range(-1, 1) * v * Math.max(2, params.points * 0.5)), 3, 24),
        inner: clamp(params.inner + cellRng.range(-0.25, 0.25) * v, 0.04, 0.95),
        curve: clamp(params.curve + cellRng.range(-0.3, 0.3) * v, 0, 1),
        rot: (params.twist + (g === 1 ? 0 : cellRng.range(-45, 45) * v)) * DEG,
        jitter: params.jitter,
      };

      const stroke = params.style !== 'solid' || isStrokeMode(shape.mode);
      for (let e = 0; e < echoes; e++) {
        const t = echoes === 1 ? 1 : 1 - e / echoes;
        const shapeRng = cellRng.fork('shape'); // same jitter for every echo, so echoes nest
        const paths = glyphPaths({ ...shape, satellites: e === 0 }, cx, cy, R * t, shapeRng);
        const isAccent = params.accentCore && echoes > 1 && e === echoes - 1;
        const color = isAccent ? colors.spot : colors.ink;
        const attrs = stroke
          ? `fill="none" stroke="${color}" stroke-width="${f(isStrokeMode(shape.mode) && params.style === 'solid' ? Math.max(sw * 2.2, R * 0.03) : sw)}" stroke-linejoin="round" stroke-linecap="round"`
          : `fill="${color}"`;
        (isAccent ? accent : primary).push(`<path d="${paths.join('')}" ${attrs}/>`);
      }

      // accent core: a spot dot at the heart of single-layer glyphs
      if (params.accentCore && echoes === 1) {
        const coreR = R * (shape.mode === 'orbit' ? 0.12 : shape.mode === 'flower' ? 0.14 : 0.07);
        if (shape.mode === 'orbit' || shape.mode === 'flower' || shape.mode === 'asterisk' || params.style === 'outline') {
          accent.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(coreR)}" fill="${colors.spot}"/>`);
        }
      }
    }
  }

  const modeLabel = g > 1 && params.mixModes ? 'MIXED' : params.mode.toUpperCase();
  return {
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `${modeLabel} ${Math.round(params.points)}PT ${params.style.toUpperCase()}${g > 1 ? ` ${g}×${g}` : ''}`,
  };
}
