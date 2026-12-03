import { Noise2D, PRNG } from 'mimeographist/core';
import type { GeneratedLayers, MeshParams } from '../../types';
import { DEG, f, GeneratorContext, polylineToD, quadToD, rotateXYZ, Vec2, Vec3 } from '../math';

interface ProjectedQuad {
  z: number;
  pts: [Vec2, Vec2, Vec2, Vec2];
  checker: boolean;
  peak: number;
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

  const project = (v: Vec3, scaleR: number): { p: Vec2; z: number } => {
    const r = rotateXYZ(v, rx, ry, 0);
    const camDist = 4.2;
    const persp = camDist / (camDist - r.z);
    return {
      p: {
        x: cx + r.x * scaleR * persp,
        y: cy + r.y * scaleR * persp,
      },
      z: r.z,
    };
  };

  const quads: ProjectedQuad[] = [];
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
        const pt3: Vec3 = {
          x: u * 1.08,
          y: -h * 0.58 + 0.08,
          z: v * 1.08,
        };
        const pr = project(pt3, scaleR);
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
        quads.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (r + c) % 2 === 0,
          peak: (a.h + b.h + cc.h + d.h) * 0.25,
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
        quads.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (i + j) % 2 === 0,
          peak: 0,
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
  } else {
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
        quads.push({
          z: (a.z + b.z + cc.z + d.z) * 0.25,
          pts: [a.p, b.p, cc.p, d.p],
          checker: (i + j) % 2 === 0,
          peak: 0,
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
  }

  if (params.fillMode === 'wireframe') {
    for (const rp of rowPaths) {
      primary.push(
        `<path d="${polylineToD(rp)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.85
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
    quads.sort((a, b) => a.z - b.z);
    if (colors.paper !== null) {
      // Opaque paper mode: crisp back-to-front painter's quads
      const paperBack = colors.paper;
      for (const q of quads) {
        const fill = params.fillMode === 'checker' ? (q.checker ? colors.ink : paperBack) : paperBack;
        primary.push(
          `<path d="${quadToD(q.pts[0], q.pts[1], q.pts[2], q.pts[3])}" fill="${fill}" stroke="${
            colors.ink
          }" stroke-width="${f(sw * 0.75)}" stroke-linejoin="round"/>`
        );
      }
    } else {
      // Transparent alpha ground: true SVG <mask> depth-band knockouts so zero opaque paper ever renders!
      const bandCount = Math.min(14, Math.max(4, Math.ceil(quads.length / 36)));
      const bands: ProjectedQuad[][] = Array.from({ length: bandCount }, () => []);
      for (let i = 0; i < quads.length; i++) {
        const b = Math.min(bandCount - 1, Math.floor((i / quads.length) * bandCount));
        bands[b].push(quads[i]);
      }

      const bandSilhouettes = bands.map((band) =>
        band.map((q) => quadToD(q.pts[0], q.pts[1], q.pts[2], q.pts[3])).join(' ')
      );

      for (let b = 0; b < bandCount; b++) {
        const band = bands[b];
        if (band.length === 0) continue;
        const innerPaths = band
          .map((q) => {
            const fill = params.fillMode === 'checker' && q.checker ? colors.ink : 'none';
            return `<path d="${quadToD(q.pts[0], q.pts[1], q.pts[2], q.pts[3])}" fill="${fill}" stroke="${
              colors.ink
            }" stroke-width="${f(sw * 0.78)}" stroke-linejoin="round"/>`;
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

  if (params.accentContour && peakRidge.length >= 2) {
    accent.push(
      `<path d="${polylineToD(peakRidge)}" fill="none" stroke="${colors.spot}" stroke-width="${f(
        sw * 1.8
      )}" stroke-linecap="round" stroke-linejoin="round"/>`
    );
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
