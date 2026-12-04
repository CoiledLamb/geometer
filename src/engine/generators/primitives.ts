import type { MeshParams } from '../../types';
import type { Vec3 } from '../math';

export type PrimitiveKind = MeshParams['primitive'];

/**
 * One planar face of a primitive solid. `pts` has 4 corners in bilinear order
 * (a → b → c → d around the face); triangles repeat their apex as the last two corners,
 * so subdividing them draws lines that converge on the apex. `normal` points outward.
 */
export interface PrimitiveFace {
  pts: [Vec3, Vec3, Vec3, Vec3];
  normal: Vec3;
  /** Subdivisions along a→b and along b→c. */
  nu: number;
  nv: number;
  /** Part of the "top" outline drawn in spot when ACCENT is on. */
  top?: boolean;
}

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function normalize(p: Vec3): Vec3 {
  const l = Math.hypot(p.x, p.y, p.z) || 1;
  return { x: p.x / l, y: p.y / l, z: p.z / l };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Outward normal of a (possibly degenerate) quad, flipped to point away from `inside`. */
function outward(pts: Vec3[], inside: Vec3): Vec3 {
  const [a, b, c, d] = pts;
  let n = cross(sub(c, a), sub(d, b));
  if (Math.hypot(n.x, n.y, n.z) < 1e-9) n = cross(sub(b, a), sub(c, a));
  const center = { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4, z: (a.z + b.z + c.z + d.z) / 4 };
  if (dot(n, sub(center, inside)) < 0) n = { x: -n.x, y: -n.y, z: -n.z };
  return normalize(n);
}

function face(pts: Vec3[], inside: Vec3, nu: number, nv: number, top = false): PrimitiveFace {
  const q = (pts.length === 3 ? [pts[0], pts[1], pts[2], pts[2]] : pts) as [Vec3, Vec3, Vec3, Vec3];
  return { pts: q, normal: outward(q, inside), nu, nv, top };
}

/**
 * Builds a primitive centered on the origin, roughly within the unit sphere. Screen y points
 * down, so "up" is -y. `height` scales the vertical extent; `div` and `bands` set the face grid.
 */
export function buildPrimitive(kind: PrimitiveKind, height: number, div: number, bands: number, segments: number): PrimitiveFace[] {
  const h = 0.5 * height;
  const O = v(0, 0, 0);
  const faces: PrimitiveFace[] = [];

  if (kind === 'cube') {
    const s = 0.62;
    const c = [
      v(-s, -h, -s), v(s, -h, -s), v(s, -h, s), v(-s, -h, s), // top (y = -h)
      v(-s, h, -s), v(s, h, -s), v(s, h, s), v(-s, h, s), // bottom
    ];
    faces.push(face([c[0], c[1], c[2], c[3]], O, div, div, true));
    faces.push(face([c[4], c[5], c[6], c[7]], O, div, div));
    faces.push(face([c[0], c[1], c[5], c[4]], O, div, bands));
    faces.push(face([c[1], c[2], c[6], c[5]], O, div, bands));
    faces.push(face([c[2], c[3], c[7], c[6]], O, div, bands));
    faces.push(face([c[3], c[0], c[4], c[7]], O, div, bands));
    return faces;
  }

  if (kind === 'pyramid' || kind === 'prism') {
    const s = 0.7;
    if (kind === 'pyramid') {
      const apex = v(0, -h, 0);
      const b = [v(-s, h, -s), v(s, h, -s), v(s, h, s), v(-s, h, s)];
      const inside = v(0, h * 0.5, 0);
      faces.push(face(b, inside, div, div));
      for (let i = 0; i < 4; i++) faces.push(face([b[i], b[(i + 1) % 4], apex], inside, div, bands));
      return faces;
    }
    // triangular prism lying along z: triangle profile in x/y
    const d = 0.7;
    const tri = (z: number) => [v(-s, h, z), v(s, h, z), v(0, -h, z)];
    const f0 = tri(-d);
    const f1 = tri(d);
    const inside = v(0, h / 3, 0);
    faces.push(face(f0, inside, div, bands));
    faces.push(face(f1, inside, div, bands));
    faces.push(face([f0[0], f0[1], f1[1], f1[0]], inside, div, div)); // floor
    faces.push(face([f0[1], f0[2], f1[2], f1[1]], inside, bands, div, true));
    faces.push(face([f0[2], f0[0], f1[0], f1[2]], inside, bands, div));
    return faces;
  }

  if (kind === 'cylinder' || kind === 'cone') {
    const r = 0.66;
    const n = Math.max(6, segments);
    const ring = (y: number, rad: number) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return v(Math.cos(a) * rad, y, Math.sin(a) * rad);
      });
    const bottom = ring(h, r);
    const top = kind === 'cylinder' ? ring(-h, r) : null;
    const apex = v(0, -h, 0);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (top) faces.push(face([top[i], top[j], bottom[j], bottom[i]], O, 1, bands));
      else faces.push(face([bottom[i], bottom[j], apex], O, 1, bands));
      // caps as fans: [rim_i, rim_j, center, center] subdivided along v gives concentric rings
      faces.push(face([bottom[j], bottom[i], v(0, h, 0)], O, 1, Math.max(1, Math.round(div / 2))));
      if (top) faces.push(face([top[i], top[j], v(0, -h, 0)], O, 1, Math.max(1, Math.round(div / 2)), true));
    }
    return faces;
  }

  if (kind === 'octahedron') {
    const s = 0.86;
    const top = v(0, -s * height * 0.6, 0);
    const bot = v(0, s * height * 0.6, 0);
    const eq = [v(s, 0, 0), v(0, 0, s), v(-s, 0, 0), v(0, 0, -s)];
    for (let i = 0; i < 4; i++) {
      const a = eq[i];
      const b = eq[(i + 1) % 4];
      faces.push(face([a, b, top], O, div, div, true));
      faces.push(face([b, a, bot], O, div, div));
    }
    return faces;
  }

  // STAIRS: k columns rising to the right, extruded along z. Internal walls are skipped,
  // so OCCLUDED shows only the outside: treads, exposed risers, the two stepped profiles.
  const k = Math.max(2, Math.min(9, bands));
  const w = 0.8;
  const d = 0.5;
  const colW = (2 * w) / k;
  const topOf = (i: number) => h - ((i + 1) / k) * (2 * h);
  for (let i = 0; i < k; i++) {
    const x0 = -w + i * colW;
    const x1 = x0 + colW;
    const yt = topOf(i);
    const inside = v((x0 + x1) / 2, (yt + h) / 2, 0);
    faces.push(face([v(x0, yt, -d), v(x1, yt, -d), v(x1, yt, d), v(x0, yt, d)], inside, 1, div, true)); // tread
    faces.push(face([v(x0, h, -d), v(x1, h, -d), v(x1, h, d), v(x0, h, d)], inside, 1, div)); // floor
    faces.push(face([v(x0, yt, -d), v(x1, yt, -d), v(x1, h, -d), v(x0, h, -d)], inside, 1, 1)); // back profile
    faces.push(face([v(x0, yt, d), v(x1, yt, d), v(x1, h, d), v(x0, h, d)], inside, 1, 1)); // front profile
    const prevTop = i === 0 ? h : topOf(i - 1);
    faces.push(face([v(x0, yt, -d), v(x0, yt, d), v(x0, prevTop, d), v(x0, prevTop, -d)], inside, div, 1)); // riser
    if (i === k - 1) faces.push(face([v(x1, yt, -d), v(x1, yt, d), v(x1, h, d), v(x1, h, -d)], inside, div, 1)); // back wall
  }
  return faces;
}
