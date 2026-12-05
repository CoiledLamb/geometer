import { PRNG } from 'brutalbench/prng';
import type { ChordsParams, GeneratedLayers } from '../../types';
import { clamp, f, GeneratorContext } from '../math';

const DEG = Math.PI / 180;
const RULES: ChordsParams['rule'][] = ['all', 'star', 'times'];

interface Figure {
  rule: ChordsParams['rule'];
  shape: ChordsParams['shape'];
  points: number;
  step: number;
  arc: number;
  rot: number;
}

type Pt = { x: number; y: number };

/** Polygon outlines, sized so they read about as large as the circle. Clockwise on screen. */
function polygon(shape: ChordsParams['shape']): { verts: Pt[]; startEdge: number } {
  const spec: Record<Exclude<ChordsParams['shape'], 'circle'>, [number, number, number, number]> = {
    // sides, circumradius (× R), first vertex angle, where along the outline "up" sits (in edges)
    square: [4, 1.15, -135, 0.5],
    triangle: [3, 1.2, -90, 0],
    hex: [6, 1.03, -90, 0],
  };
  const [m, k, a0, startEdge] = spec[shape as Exclude<ChordsParams['shape'], 'circle'>];
  const verts: Pt[] = [];
  for (let i = 0; i < m; i++) {
    const a = (a0 + (i * 360) / m) * DEG;
    verts.push({ x: Math.cos(a) * k, y: Math.sin(a) * k });
  }
  return { verts, startEdge };
}

/**
 * A point on the outline at t (fraction of a full turn, 0 = straight up, clockwise),
 * for a unit radius around the origin. Polygons are walked by perimeter, so points
 * spread evenly along their edges.
 */
function outlineAt(shape: ChordsParams['shape'], t: number): Pt {
  if (shape === 'circle') {
    const a = -Math.PI / 2 + t * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  const { verts, startEdge } = polygon(shape);
  const m = verts.length;
  const d = (((t * m + startEdge) % m) + m) % m;
  const k = Math.floor(d);
  const u = d - k;
  const a = verts[k];
  const b = verts[(k + 1) % m];
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

/** Outline fractions for each point: evenly round the whole outline, or end to end along part of it. */
function pointTs(fig: Figure): number[] {
  const full = fig.arc >= 359.5;
  const span = clamp(fig.arc, 30, 360) / 360;
  const n = fig.points;
  const ts: number[] = [];
  for (let i = 0; i < n; i++) ts.push(full ? i / n : -span / 2 + (i / Math.max(1, n - 1)) * span);
  return ts;
}

function place(shape: ChordsParams['shape'], t: number, rot: number, cx: number, cy: number, R: number): Pt {
  const p = outlineAt(shape, t);
  const c = Math.cos(rot * DEG);
  const s = Math.sin(rot * DEG);
  return { x: cx + (p.x * c - p.y * s) * R, y: cy + (p.x * s + p.y * c) * R };
}

/** The chord list as index pairs, deduplicated so no line is drawn twice. */
function chordPairs(fig: Figure): [number, number][] {
  const n = fig.points;
  const seen = new Set<number>();
  const out: [number, number][] = [];
  const add = (a: number, b: number) => {
    if (a === b) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * 4096 + hi;
    if (seen.has(key)) return;
    seen.add(key);
    out.push([lo, hi]);
  };
  if (fig.rule === 'all') {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) add(i, j);
  } else if (fig.rule === 'star') {
    const k = Math.max(1, Math.round(fig.step));
    for (let i = 0; i < n; i++) add(i, (i + k) % n);
  } else {
    for (let i = 0; i < n; i++) add(i, ((Math.round(i * fig.step) % n) + n) % n);
  }
  return out;
}

/**
 * CHORDS: string art. Points on a circle (or part of one) joined by chords:
 * every pair (a mystic rose), every k-th point (a star polygon), or i to k·i
 * (a times table, whose envelope draws cardioids and nephroids).
 */
export function generateChords(params: ChordsParams, ctx: GeneratorContext): GeneratedLayers {
  const rng = new PRNG(`chords:${ctx.seed}`);
  const { colors } = ctx;
  const primary: string[] = [];
  const accent: string[] = [];

  const g = clamp(Math.round(params.gridSize), 1, 6);
  const cell = Math.min(ctx.innerW / g, ctx.innerH / g);
  const x0 = ctx.cx - (cell * g) / 2;
  const y0 = ctx.cy - (cell * g) / 2;
  const R = cell * (g === 1 ? 0.46 : 0.42);
  // line weight follows the plate stroke, and thins a little as a sheet gets denser
  const w = Math.max(0.3, ctx.strokeWidth * clamp(params.weight, 0.2, 8) * (g === 1 ? 1 : 0.8));
  const jit = clamp(params.jitter, 0, 1);

  for (let row = 0; row < g; row++) {
    for (let col = 0; col < g; col++) {
      const r = rng.fork(`cell:${row}:${col}`);
      const cx = x0 + (col + 0.5) * cell;
      const cy = y0 + (row + 0.5) * cell;
      const rule = g > 1 && params.mixRules ? r.pick(RULES) : params.rule;
      const shape = params.shape ?? 'circle';
      // the seed moves every figure a little at low jitter, a lot at high; sheet cells always wander some
      const v = g === 1 ? jit : 0.25 + jit * 0.75;
      const basePts = Math.round(params.points);
      const maxPts = rule === 'all' ? 30 : 160;
      const points = clamp(Math.round(basePts + r.range(-1, 1) * v * Math.max(2, basePts * 0.45)), 3, maxPts);
      let step = params.step + r.range(-1, 1) * v * 2.5;
      step = rule === 'star' ? clamp(Math.round(step), 1, Math.max(1, Math.floor(points / 2))) : clamp(Math.round(step * 2) / 2, 1.5, 24);
      // with jitter, some figures open into crescents
      const arc =
        params.arc < 359.5
          ? clamp(params.arc + r.range(-1, 1) * v * 60, 60, 359)
          : v > 0 && shape === 'circle' && r.next() < v * 0.4
          ? r.range(150, 260)
          : 360;
      // polygons stay square to the page; only circles and crescents turn with the seed
      const rot = params.rotation + (shape !== 'circle' && arc >= 359.5 ? 0 : r.range(-1, 1) * v * (arc < 359.5 ? 180 : 360 / points));
      const fig: Figure = { rule, shape, points, step, arc, rot };

      const ts = pointTs(fig);
      let pts = ts.map((t) => place(shape, t, rot, cx, cy, R));
      // a partial outline is lopsided around the centre, so recentre the figure on its own box
      let ox = 0;
      let oy = 0;
      if (arc < 359.5) {
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        ox = cx - (Math.min(...xs) + Math.max(...xs)) / 2;
        oy = cy - (Math.min(...ys) + Math.max(...ys)) / 2;
        pts = pts.map((p) => ({ x: p.x + ox, y: p.y + oy }));
      }
      const d = chordPairs(fig)
        .map(([a, b]) => `M${f(pts[a].x)} ${f(pts[a].y)}L${f(pts[b].x)} ${f(pts[b].y)}`)
        .join('');
      primary.push(
        `<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="${f(w)}" stroke-linecap="round"/>`
      );

      if (params.hull) {
        const hullCol = params.accent ? colors.spot : colors.ink;
        // the ring follows the outline itself (corners included), not just the points
        const full = arc >= 359.5;
        const t0 = full ? 0 : ts[0];
        const t1 = full ? 1 : ts[ts.length - 1];
        const steps = shape === 'circle' ? 128 : 240;
        const ringPts: Pt[] = [];
        for (let i = 0; i <= steps; i++) ringPts.push(place(shape, t0 + ((t1 - t0) * i) / steps, rot, cx + ox, cy + oy, R));
        const ring = ringPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${f(p.x)} ${f(p.y)}`).join('') + (full ? 'Z' : '');
        (params.accent ? accent : primary).push(
          `<path d="${ring}" fill="none" stroke="${hullCol}" stroke-width="${f(w * 1.8)}" stroke-linejoin="round" stroke-linecap="round"/>`
        );
      }
      if (params.nodes) {
        const nodeR = Math.max(w * 1.6, R * 0.018);
        const nodeCol = params.accent ? colors.spot : colors.ink;
        (params.accent ? accent : primary).push(
          `<path d="${pts
            .map((p) => `M${f(p.x - nodeR)} ${f(p.y)}a${f(nodeR)} ${f(nodeR)} 0 1 0 ${f(nodeR * 2)} 0a${f(nodeR)} ${f(nodeR)} 0 1 0 ${f(-nodeR * 2)} 0`)
            .join('')}" fill="${nodeCol}"/>`
        );
      }
    }
  }

  const ruleLabel = g > 1 && params.mixRules ? 'MIXED' : params.rule === 'all' ? 'ROSE' : params.rule.toUpperCase();
  return {
    grid: [],
    primary,
    accent,
    reticle: [],
    metaLabel: `CHORDS ${ruleLabel} ${Math.round(params.points)}PT${params.arc < 359.5 ? ` ${Math.round(params.arc)}°` : ''}${g > 1 ? ` ${g}×${g}` : ''}`,
  };
}
