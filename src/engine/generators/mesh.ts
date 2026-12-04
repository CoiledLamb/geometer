import { Noise2D, PRNG } from 'mimeographist/core';
import type { GeneratedLayers, MeshParams } from '../../types';
import { DEG, f, GeneratorContext, polylineToD, quadToD, rotateXYZ, Vec2, Vec3 } from '../math';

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
  const project = (v: Vec3, scaleR: number): { p: Vec2; z: number } => {
    const r = rotateXYZ(v, rx, ry, 0);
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
          const maskId = `geo-mesh-occ-${b}`;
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

  if (params.accentContour && peakRidge.length >= 2 && params.surface !== 'geodesic') {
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
    metaLabel: `${params.surface.toUpperCase()} ${cols}×${rows}`,
  };
}
