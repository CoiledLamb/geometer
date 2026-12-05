import {
  type BenchPaletteSpec,
  getBenchPalette,
  inkOf,
  isLightInk,
  spotOf,
  toBenchPaletteSpec,
  tonesOf,
} from 'brutalbench/palettes';
import type { GeometerDocument, ResolvedPlateColors } from '../types';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const DEG = Math.PI / 180;

export function f(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function rotateXYZ(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // Rotate Y (spin), then X (pitch/tilt), then Z (roll)
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = p.x * cy + p.z * sy;
  const y1 = p.y;
  const z1 = -p.x * sy + p.z * cy;

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const x2 = x1;
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return {
    x: x2 * cz - y2 * sz,
    y: x2 * sz + y2 * cz,
    z: z2,
  };
}

export function polylineToD(pts: Vec2[], closed = false): string {
  if (pts.length < 2) return '';
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length; i++) {
    d += `L${f(pts[i].x)} ${f(pts[i].y)}`;
  }
  if (closed) d += 'Z';
  return d;
}

export function quadToD(a: Vec2, b: Vec2, c: Vec2, d: Vec2): string {
  return `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}L${f(c.x)} ${f(c.y)}L${f(d.x)} ${f(d.y)}Z`;
}

export function circleArcD(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number
): string {
  const x0 = cx + Math.cos(a0) * r;
  const y0 = cy + Math.sin(a0) * r;
  const x1 = cx + Math.cos(a1) * r;
  const y1 = cy + Math.sin(a1) * r;
  const span = a1 - a0;
  const large = Math.abs(span) > Math.PI ? 1 : 0;
  const sweep = span >= 0 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${large} ${sweep} ${f(x1)} ${f(y1)}`;
}

/** The document's palette: its inline copy when custom, else the bench palette by id. */
export function resolveDocPalette(doc: GeometerDocument): BenchPaletteSpec {
  return doc.palette ? toBenchPaletteSpec({ ...doc.palette, id: doc.paletteId }) : getBenchPalette(doc.paletteId);
}

export function resolvePlateColors(doc: GeometerDocument): ResolvedPlateColors {
  const pal = resolveDocPalette(doc);
  const ink = inkOf(pal);
  return {
    paper: doc.transparentGround || pal.ground === null ? null : pal.ground,
    paperSolid: pal.ground ?? (isLightInk(pal) ? '#0A0A0A' : '#EBE7DF'),
    ink,
    // A duotone has no middle tone, so its muted ink is the ink itself.
    muted: pal.ramp.length >= 3 ? tonesOf(pal, 4)[2] : ink,
    spot: spotOf(pal),
  };
}

export interface GeneratorContext {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  innerW: number;
  innerH: number;
  strokeWidth: number;
  colors: ResolvedPlateColors;
  seed: string;
  /**
   * Prefix for every clip/mask/pattern id in this drawing, hashed from the doc. Two exports
   * pasted into one page or SVG file then never grab each other's masks.
   */
  idp: string;
}
