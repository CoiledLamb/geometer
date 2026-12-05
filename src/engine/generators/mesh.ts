import { Noise2D, PRNG } from 'brutalbench/prng';
import type { GeneratedLayers, MeshParams } from '../../types';
import { DEG, f, GeneratorContext, lerp, polylineToD, quadToD, rotateXYZ, Vec2, Vec3 } from '../math';
import { buildPrimitive } from './primitives';

interface ProjectedFace {
  z: number;
  pts: Vec2[];
  checker: boolean;
}

function buildSubdividedIcosphere(subdiv: number): { verts: Vec3[]; faces: [number, number, number][] } {
  const phi = (1 + Math.sqrt(5)) * 0.5;
  const raw: Vec3[] = [
    { x: -1, y: phi, z: 0 },
    { x: 1, y: phi, z: 0 },
    { x: -1, y: -phi, z: 0 },
    { x: 1, y: -phi, z: 0 },
    { x: 0, y: -1, z: phi },
    { x: 0, y: 1, z: phi },
    { x: 0, y: -1, z: -phi },
    { x: 0, y: 1, z: -phi },
    { x: phi, y: 0, z: -1 },
    { x: phi, y: 0, z: 1 },
    { x: -phi, y: 0, z: -1 },
    { x: -phi, y: 0, z: 1 },
  ];
  const norm = (v: Vec3): Vec3 => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const verts = raw.map(norm);
  let faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  for (let s = 0; s < subdiv; s++) {
    const cache = new Map<string, number>();
    const mid = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const va = verts[a];
      const vb = verts[b];
      const idx = verts.length;
      verts.push(norm({ x: (va.x + vb.x) * 0.5, y: (va.y + vb.y) * 0.5, z: (va.z + vb.z) * 0.5 }));
      cache.set(key, idx);
      return idx;
    };
    const next: [number, number, number][] = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  return { verts, faces };
}

/**
 * Centers the projected surface on (cx, cy) and shrinks it (never enlarges) to fit the
 * plate's inner box. Points are shared by faces/paths, so mutating them updates everything.
 */
function fitPointsToPlate(pts: Vec2[], cx: number, cy: number, halfW: number, halfH: number): void {
  if (pts.length === 0) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const bw = maxX - minX;
  const bh = maxY - minY;
  const k = Math.min(1, bw > 0 ? (halfW * 2) / bw : 1, bh > 0 ? (halfH * 2) / bh : 1);
  const mx = (minX + maxX) * 0.5;
  const my = (minY + maxY) * 0.5;
  for (const p of pts) {
    p.x = cx + (p.x - mx) * k;
    p.y = cy + (p.y - my) * k;
  }
}

function faceToD(pts: Vec2[]): string {
  if (pts.length === 4) return quadToD(pts[0], pts[1], pts[2], pts[3]);
  return polylineToD(pts, true);
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export function generateMesh(params: MeshParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { width, height, cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`mesh:${seed}`);
  const noise = new Noise2D(`mesh-n:${seed}`);
  const cols = Math.max(4, Math.round(params.cols));
  const rows = Math.max(4, Math.round(params.rows));
  const rx = params.pitch * DEG;
  const ry = params.yaw * DEG;
  const amp = params.amplitude;
  const freq = params.frequency;
  const twist = params.twist;

  // Every projected point is kept so the finished surface can be shrunk to fit the plate
  // (terrain and ribbon can otherwise run past the margin and get clipped at the edge).
  const projectedPts: Vec2[] = [];
  const project = (v: Vec3, scaleR: number, pitch = rx): { p: Vec2; z: number } => {
    const r = rotateXYZ(v, pitch, ry, 0);
    const camDist = 4.2;
    const persp = camDist / (camDist - r.z);
    const p = {
      x: cx + r.x * scaleR * persp,
      y: cy + r.y * scaleR * persp,
    };
    projectedPts.push(p);
    return { p, z: r.z };
  };

  const faces: ProjectedFace[] = [];
  const rowPaths: Vec2[][] = [];
  const colPaths: Vec2[][] = Array.from({ length: cols + 1 }, () => []);
  let peakRidge: Vec2[] = [];
  const accentLoops: Vec2[][] = [];

  if (params.surface === 'terrain') {
    const scaleR = radius * 0.86;
    const offX = rng.range(-10, 10);
    const offZ = rng.range(-10, 10);
    const gridProj: { p: Vec2; z: number; h: number }[][] = [];
    let bestRow = Math.floor(rows / 2);
    let bestSum = -Infinity;

    for (let r = 0; r <= rows; r++) {
      const v = (r / rows) * 2 - 1;
      const line: { p: Vec2; z: number; h: number }[] = [];
      const row2d: Vec2[] = [];
      let rowPeakSum = 0;
      for (let c = 0; c <= cols; c++) {
        const u = (c / cols) * 2 - 1;
        const dist = Math.hypot(u, v);
        const envelope = Math.exp(-dist * dist * (0.45 + Math.abs(twist) * 0.4));
        const n1 = noise.fbm(u * freq * 1.15 + offX, v * freq * 1.15 + offZ, 3);
        const wave = Math.sin((u * freq * 2.4 + v * twist * 2.2) * Math.PI * 0.65) * 0.42;
        const h = (n1 * 0.78 + wave) * amp * (0.45 + 0.55 * envelope);
        const pr = project({ x: u * 1.08, y: -h * 0.58 + 0.08, z: v * 1.08 }, scaleR);
        line.push({ p: pr.p, z: pr.z, h });
        row2d.push(pr.p);
        colPaths[c].push(pr.p);
        rowPeakSum += h;
      }
      gridProj.push(line);
      rowPaths.push(row2d);
      if (rowPeakSum > bestSum) {
        bestSum = rowPeakSum;
        bestRow = r;
      }
    }
    peakRidge = rowPaths[bestRow];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = gridProj[r][c];
        const b = gridProj[r][c + 1];
        const cc = gridProj[r + 1][c + 1];
        const d = gridProj[r + 1][c];
        faces.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (r + c) % 2 === 0,
        });
      }
    }
  } else if (params.surface === 'ribbon') {
    const scaleR = radius * 0.84;
    const uSteps = Math.max(16, cols * 2);
    const vSteps = Math.max(4, Math.min(20, Math.round(rows * 0.5)));
    const gridProj: { p: Vec2; z: number }[][] = [];
    const halfTurns = Math.max(0.5, Math.abs(twist) + 0.5) * (twist < 0 ? -1 : 1);
    const ribbonW = 0.28 + amp * 0.24;

    for (let i = 0; i <= uSteps; i++) {
      const t = (i / uSteps) * Math.PI * 2;
      const line: { p: Vec2; z: number }[] = [];
      for (let j = 0; j <= vSteps; j++) {
        const s = ((j / vSteps) * 2 - 1) * ribbonW;
        const halfA = t * halfTurns;
        const rad = 0.86 + s * Math.cos(halfA) + Math.sin(t * Math.round(freq)) * amp * 0.14;
        const x = rad * Math.cos(t);
        const z = rad * Math.sin(t);
        const y = s * Math.sin(halfA) + Math.cos(t * Math.max(1, Math.round(freq))) * amp * 0.12;
        line.push(project({ x, y, z }, scaleR));
      }
      gridProj.push(line);
    }

    peakRidge = gridProj.map((row) => row[0].p);

    for (let i = 0; i < uSteps; i++) {
      for (let j = 0; j < vSteps; j++) {
        const a = gridProj[i][j];
        const b = gridProj[i + 1][j];
        const cc = gridProj[i + 1][j + 1];
        const d = gridProj[i][j + 1];
        faces.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (i + j) % 2 === 0,
        });
      }
    }

    for (let j = 0; j <= vSteps; j++) {
      rowPaths.push(gridProj.map((r) => r[j].p));
    }
    colPaths.length = 0;
    for (let i = 0; i < uSteps; i += Math.max(1, Math.round(uSteps / cols))) {
      colPaths.push(gridProj[i].map((pt) => pt.p));
    }
  } else if (params.surface === 'torus') {
    const scaleR = radius * 0.8;
    const majorR = 0.72;
    const minorR = 0.24 + amp * 0.2;
    const uSteps = Math.max(12, cols);
    const vSteps = Math.max(8, rows);
    const gridProj: { p: Vec2; z: number }[][] = [];

    for (let i = 0; i <= uSteps; i++) {
      const u = (i / uSteps) * Math.PI * 2;
      const line: { p: Vec2; z: number }[] = [];
      for (let j = 0; j <= vSteps; j++) {
        const v = (j / vSteps) * Math.PI * 2 + u * twist * 0.5;
        const pinch = 1 + Math.sin(u * Math.max(1, Math.round(freq))) * amp * 0.16;
        const rLocal = majorR + minorR * pinch * Math.cos(v);
        const x = rLocal * Math.cos(u);
        const z = rLocal * Math.sin(u);
        const y = minorR * pinch * Math.sin(v);
        line.push(project({ x, y, z }, scaleR));
      }
      gridProj.push(line);
    }

    peakRidge = gridProj.map((row) => row[Math.floor(vSteps * 0.25)].p);

    for (let i = 0; i < uSteps; i++) {
      for (let j = 0; j < vSteps; j++) {
        const a = gridProj[i][j];
        const b = gridProj[i + 1][j];
        const cc = gridProj[i + 1][j + 1];
        const d = gridProj[i][j + 1];
        faces.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (i + j) % 2 === 0,
        });
      }
    }

    for (let j = 0; j <= vSteps; j++) {
      rowPaths.push(gridProj.map((r) => r[j].p));
    }
    colPaths.length = 0;
    for (let i = 0; i < uSteps; i++) {
      colPaths.push(gridProj[i].map((pt) => pt.p));
    }
  } else if (params.surface === 'blob') {
    // Organic Harmonic / Noise-Deformed Brutalist Blob Sphere (003, 048, 050, 063, 100)
    const scaleR = radius * 0.78;
    const uSteps = Math.max(12, cols);
    const vSteps = Math.max(8, rows);
    const offA = rng.range(-6, 6);
    const offB = rng.range(-6, 6);
    const gridProj: { p: Vec2; z: number }[][] = [];

    for (let j = 0; j <= vSteps; j++) {
      const phi = (j / vSteps) * Math.PI; // 0 (north pole) -> PI (south pole)
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const line: { p: Vec2; z: number }[] = [];
      for (let i = 0; i <= uSteps; i++) {
        const theta = (i / uSteps) * Math.PI * 2 + cosP * twist * 0.85;
        const nx = sinP * Math.cos(theta);
        const ny = cosP;
        const nz = sinP * Math.sin(theta);

        // Spherical harmonic lobes + smooth periodic noise + optional equatorial pinch
        const nVal =
          noise.fbm(nx * freq * 0.9 + offA, ny * freq * 0.9 + nz * freq * 0.65 + offB, 3) * 0.55 +
          Math.sin(theta * Math.max(1, Math.round(freq)) + phi * 2) * Math.sin(phi * 2) * 0.35;
        const pinch = twist < 0 ? 1 + twist * 0.32 * Math.pow(sinP, 2) : 1;
        const rad = Math.max(0.28, (0.86 + nVal * amp * 0.56) * pinch);

        line.push(project({ x: nx * rad, y: ny * rad, z: nz * rad }, scaleR));
      }
      gridProj.push(line);
    }

    const eqRow = Math.floor(vSteps * 0.5);
    peakRidge = gridProj[eqRow].map((pt) => pt.p);

    for (let j = 0; j < vSteps; j++) {
      for (let i = 0; i < uSteps; i++) {
        const a = gridProj[j][i];
        const b = gridProj[j][i + 1];
        const cc = gridProj[j + 1][i + 1];
        const d = gridProj[j + 1][i];
        faces.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (i + j) % 2 === 0,
        });
      }
    }

    for (let j = 1; j < vSteps; j++) {
      rowPaths.push(gridProj[j].map((r) => r.p));
    }
    colPaths.length = 0;
    for (let i = 0; i < uSteps; i++) {
      colPaths.push(gridProj.map((r) => r[i].p));
    }
  } else if (params.surface === 'primitive') {
    // BRUTALIST PRIMITIVES: cube, pyramid, prism, cylinder, cone, octahedron, stairs.
    // Faces are gridded (U/V DIVISIONS), then tapered and twisted about the vertical axis.
    const scaleR = radius * 0.8;
    // The surfaces above are seen from under their tilt (wireframes read either way). Solids
    // hide their back faces, so they flip the pitch and are seen from above, top face visible.
    const prx = -rx;
    const P = (v: Vec3) => project(v, scaleR, prx);
    const div = Math.max(1, Math.min(12, Math.round(cols / 4)));
    const bands = Math.max(1, Math.min(16, Math.round(rows / 4)));
    const segments = Math.max(6, Math.min(48, cols));
    const height = 0.7 + amp * 0.9;
    const prim = buildPrimitive(params.primitive, height, div, bands, segments);
    const taper = Math.max(0, Math.min(0.98, params.taper));

    let yMin = Infinity;
    let yMax = -Infinity;
    for (const fc of prim) for (const p of fc.pts) { yMin = Math.min(yMin, p.y); yMax = Math.max(yMax, p.y); }
    const span = yMax - yMin || 1;
    const twistAt = (y: number) => twist * ((yMax - y) / span) * Math.PI * 0.5;
    const shape = (p: Vec3): Vec3 => {
      const t = (yMax - p.y) / span; // 0 at the base, 1 at the top
      const k = lerp(1, 1 - taper, t);
      const a = twistAt(p.y);
      const c = Math.cos(a);
      const s = Math.sin(a);
      return { x: (p.x * c - p.z * s) * k, y: p.y, z: (p.x * s + p.z * c) * k };
    };
    const bil = (q: Vec3[], u: number, w: number): Vec3 => {
      const top = { x: lerp(q[0].x, q[1].x, u), y: lerp(q[0].y, q[1].y, u), z: lerp(q[0].z, q[1].z, u) };
      const bot = { x: lerp(q[3].x, q[2].x, u), y: lerp(q[3].y, q[2].y, u), z: lerp(q[3].z, q[2].z, u) };
      return shape({ x: lerp(top.x, bot.x, w), y: lerp(top.y, bot.y, w), z: lerp(top.z, bot.z, w) });
    };
    const facing = (n: Vec3, y: number): boolean => {
      const a = twistAt(y);
      const tn = { x: n.x * Math.cos(a) - n.z * Math.sin(a), y: n.y, z: n.x * Math.sin(a) + n.z * Math.cos(a) };
      return rotateXYZ(tn, prx, ry, 0).z > -0.02;
    };
    // twisted edges bend, so sample them finely enough to read as curves
    const samples = (n: number) => (Math.abs(twist) > 0.01 ? Math.max(n, 10) : n);

    prim.forEach((fc, fi) => {
      const cyMid = (fc.pts[0].y + fc.pts[2].y) / 2;
      const front = facing(fc.normal, cyMid);
      if (params.fillMode === 'wireframe') {
        for (let i = 0; i <= fc.nu; i++) {
          const n = samples(fc.nv);
          const line: Vec2[] = [];
          for (let j = 0; j <= n; j++) line.push(P(bil(fc.pts, i / fc.nu, j / n)).p);
          rowPaths.push(line);
        }
        for (let j = 0; j <= fc.nv; j++) {
          const n = samples(fc.nu);
          const line: Vec2[] = [];
          for (let i = 0; i <= n; i++) line.push(P(bil(fc.pts, i / n, j / fc.nv)).p);
          rowPaths.push(line);
        }
      } else {
        // Twist and taper bend a face, so each cell is culled by its own normal; `wind` maps
        // the corner order onto the face's outward side (the face lists corners either way).
        const [a0, b0, c0, d0] = fc.pts;
        const raw = cross3(sub3(c0, a0), sub3(d0, b0));
        const wind = dot3(raw, fc.normal) < 0 ? -1 : 1;
        for (let j = 0; j < fc.nv; j++) {
          for (let i = 0; i < fc.nu; i++) {
            const q = [
              bil(fc.pts, i / fc.nu, j / fc.nv),
              bil(fc.pts, (i + 1) / fc.nu, j / fc.nv),
              bil(fc.pts, (i + 1) / fc.nu, (j + 1) / fc.nv),
              bil(fc.pts, i / fc.nu, (j + 1) / fc.nv),
            ];
            const cn = cross3(sub3(q[2], q[0]), sub3(q[3], q[1]));
            const len = Math.hypot(cn.x, cn.y, cn.z);
            const seen =
              len < 1e-9 ? front : rotateXYZ({ x: (cn.x * wind) / len, y: (cn.y * wind) / len, z: (cn.z * wind) / len }, prx, ry, 0).z > -0.02;
            const corners = q.map(P);
            if (!seen) continue;
            faces.push({
              z: corners.reduce((acc, c) => acc + c.z, 0) / 4,
              pts: corners.map((c) => c.p),
              checker: (fi + i + j) % 2 === 0,
            });
          }
        }
      }
      if (fc.top && (params.fillMode === 'wireframe' || front)) {
        const n = samples(4);
        const loop: Vec2[] = [];
        const edge = (a: number, b: number, horizontal: boolean, fixed: number) => {
          for (let t = 0; t <= n; t++) {
            const s = a + ((b - a) * t) / n;
            loop.push(P(horizontal ? bil(fc.pts, s, fixed) : bil(fc.pts, fixed, s)).p);
          }
        };
        edge(0, 1, true, 0);
        edge(0, 1, false, 1);
        edge(1, 0, true, 1);
        edge(1, 0, false, 0);
        accentLoops.push(loop);
      }
    });
    colPaths.length = 0;
  } else {
    // GEODESIC / SPIKY POLYHEDRON (005, 012, 021, 023, 026, 067)
    const scaleR = radius * 0.78;
    const subdiv = cols <= 14 ? 1 : cols <= 28 ? 2 : 3;
    const { verts, faces: triIdx } = buildSubdividedIcosphere(subdiv);
    const offA = rng.range(-8, 8);
    const offB = rng.range(-8, 8);

    const projected = verts.map((v, idx) => {
      const nVal = noise.fbm(v.x * freq * 1.2 + offA, v.y * freq * 1.2 + v.z * freq * 0.8 + offB, 2);
      const spike = idx % 2 === 0 ? 1 : -0.45;
      const rad = Math.max(
        0.35,
        0.84 + nVal * amp * 0.42 + Math.abs(twist) * spike * amp * 0.26
      );
      return project({ x: v.x * rad, y: v.y * rad, z: v.z * rad }, scaleR);
    });

    for (let i = 0; i < triIdx.length; i++) {
      const [a, b, c] = triIdx[i];
      const pa = projected[a];
      const pb = projected[b];
      const pc = projected[c];
      // Backface culling in 2D screen space (keeps wireframe/occluded clean on closed solids!)
      const cross =
        (pb.p.x - pa.p.x) * (pc.p.y - pa.p.y) - (pb.p.y - pa.p.y) * (pc.p.x - pa.p.x);
      if (params.fillMode !== 'wireframe' && cross < 0) continue;
      faces.push({
        z: (pa.z + pb.z + pc.z) / 3,
        pts: [pa.p, pb.p, pc.p],
        checker: i % 2 === 0,
      });
    }

    if (params.fillMode === 'wireframe') {
      // Deduplicate shared undirected triangle edges so every interior strut renders exactly once!
      const seen = new Set<string>();
      for (const [a, b, c] of triIdx) {
        const pairs: [number, number][] = [
          [a, b],
          [b, c],
          [c, a],
        ];
        for (const [u, v] of pairs) {
          const key = u < v ? `${u}_${v}` : `${v}_${u}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rowPaths.push([projected[u].p, projected[v].p]);
        }
      }
      colPaths.length = 0;
    }

    // Highlight an equatorial/meridian ridge chain of vertices
    const band = projected.filter((_, idx) => idx < 12).map((p) => p.p);
    peakRidge = band;
  }

  fitPointsToPlate(projectedPts, cx, cy, ctx.innerW * 0.5, ctx.innerH * 0.5);

  if (params.fillMode === 'wireframe') {
    for (const rp of rowPaths) {
      primary.push(
        `<path d="${polylineToD(rp)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.82
        )}" stroke-linejoin="round"/>`
      );
    }
    for (const cp of colPaths) {
      if (cp.length < 2) continue;
      grid.push(
        `<path d="${polylineToD(cp)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.72
        )}" opacity="0.72" stroke-linejoin="round"/>`
      );
    }
  } else {
    faces.sort((a, b) => a.z - b.z);
    if (colors.paper !== null) {
      const paperBack = colors.paper;
      for (const q of faces) {
        const fill = params.fillMode === 'checker' ? (q.checker ? colors.ink : paperBack) : paperBack;
        primary.push(
          `<path d="${faceToD(q.pts)}" fill="${fill}" stroke="${colors.ink}" stroke-width="${f(
            sw * 0.75
          )}" stroke-linejoin="round"/>`
        );
      }
    } else {
      // Transparent alpha ground: depth-band SVG <mask> knockouts!
      const bandCount = Math.min(14, Math.max(4, Math.ceil(faces.length / 36)));
      const bands: ProjectedFace[][] = Array.from({ length: bandCount }, () => []);
      for (let i = 0; i < faces.length; i++) {
        const b = Math.min(bandCount - 1, Math.floor((i / faces.length) * bandCount));
        bands[b].push(faces[i]);
      }

      const bandSilhouettes = bands.map((band) => band.map((q) => faceToD(q.pts)).join(' '));

      for (let b = 0; b < bandCount; b++) {
        const band = bands[b];
        if (band.length === 0) continue;
        const innerPaths = band
          .map((q) => {
            const fill = params.fillMode === 'checker' && q.checker ? colors.ink : 'none';
            return `<path d="${faceToD(q.pts)}" fill="${fill}" stroke="${colors.ink}" stroke-width="${f(
              sw * 0.78
            )}" stroke-linejoin="round"/>`;
          })
          .join('');

        if (b < bandCount - 1) {
          const maskId = `${ctx.idp}-mesh-occ-${b}`;
          const nearerD = bandSilhouettes.slice(b + 1).filter(Boolean).join(' ');
          defs.push(
            `<mask id="${maskId}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${width}" height="${height}" fill="white"/><path d="${nearerD}" fill="black"/></mask>`
          );
          primary.push(`<g mask="url(#${maskId})">${innerPaths}</g>`);
        } else {
          primary.push(`<g>${innerPaths}</g>`);
        }
      }
    }
  }

  if (params.accentContour && params.surface === 'primitive') {
    for (const loop of accentLoops) {
      accent.push(
        `<path d="${polylineToD(loop, true)}" fill="none" stroke="${colors.spot}" stroke-width="${f(
          sw * 1.6
        )}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    }
  } else if (params.accentContour && peakRidge.length >= 2 && params.surface !== 'geodesic') {
    accent.push(
      `<path d="${polylineToD(peakRidge)}" fill="none" stroke="${colors.spot}" stroke-width="${f(
        sw * 1.8
      )}" stroke-linecap="round" stroke-linejoin="round"/>`
    );
  } else if (params.accentContour && params.surface === 'geodesic') {
    for (const pt of peakRidge) {
      accent.push(
        `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r="${f(sw * 2.1)}" fill="${colors.spot}"/>`
      );
    }
  }

  return {
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel:
      params.surface === 'primitive'
        ? `${params.primitive.toUpperCase()}${params.taper > 0.01 ? ' TAPERED' : ''}${Math.abs(twist) > 0.01 ? ' TWISTED' : ''}`
        : `${params.surface.toUpperCase()} ${cols}×${rows}`,
  };
}
