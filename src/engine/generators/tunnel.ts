import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, TunnelParams } from '../../types';
import { clamp, DEG, f, GeneratorContext, lerp, polylineToD, quadToD, rotateXYZ, Vec2 } from '../math';

export function generateTunnel(params: TunnelParams, ctx: GeneratorContext): GeneratedLayers {
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, innerW, innerH, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`tunnel:${seed}`);
  const rings = Math.max(3, Math.round(params.rings));
  const ribs = Math.max(4, Math.round(params.ribs));
  const vx = cx + params.vanishX * innerW;
  const vy = cy + params.vanishY * innerH;
  const curve = Math.max(0.25, params.depthCurve);
  const twistRad = params.twist * DEG;

  if (params.style === 'corridor') {
    const halfW = innerW * 0.5 * params.mouthScale;
    const halfH = innerH * 0.5 * params.mouthScale;
    const minScale = clamp(params.aperture, 0.03, 0.6);
    const perSide = Math.max(1, Math.round(ribs / 4));

    const ringPoint = (depthIdx: number, perimeterIdx: number): Vec2 => {
      const t = depthIdx / rings;
      const eased = Math.pow(t, curve);
      const s = lerp(1, minScale, eased);
      const totalPts = perSide * 4;
      const idx = ((perimeterIdx % totalPts) + totalPts) % totalPts;
      const side = Math.floor(idx / perSide);
      const u = (idx % perSide) / perSide;

      let lx = 0;
      let ly = 0;
      if (side === 0) {
        lx = lerp(-halfW, halfW, u);
        ly = -halfH;
      } else if (side === 1) {
        lx = halfW;
        ly = lerp(-halfH, halfH, u);
      } else if (side === 2) {
        lx = lerp(halfW, -halfW, u);
        ly = halfH;
      } else {
        lx = -halfW;
        ly = lerp(halfH, -halfH, u);
      }

      const ang = twistRad * eased;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const rx = lx * ca - ly * sa;
      const ry = lx * sa + ly * ca;
      return {
        x: lerp(cx, vx, eased) + rx * s,
        y: lerp(cy, vy, eased) + ry * s,
      };
    };

    const totalPts = perSide * 4;
    const ringGrid: Vec2[][] = [];
    for (let d = 0; d <= rings; d++) {
      const row: Vec2[] = [];
      for (let k = 0; k < totalPts; k++) {
        row.push(ringPoint(d, k));
      }
      ringGrid.push(row);
    }

    if (params.checkerFill) {
      for (let d = 0; d < rings; d++) {
        for (let k = 0; k < totalPts; k++) {
          if ((d + k) % 2 !== 0) continue;
          const kn = (k + 1) % totalPts;
          grid.push(
            `<path d="${quadToD(
              ringGrid[d][k],
              ringGrid[d][kn],
              ringGrid[d + 1][kn],
              ringGrid[d + 1][k]
            )}" fill="${colors.ink}" stroke="none"/>`
          );
        }
      }
    }

    // Optional solid blackout abyss doorway at the corridor's far end
    if (params.solidCore) {
      primary.push(
        `<path d="${polylineToD(ringGrid[rings], true)}" fill="${colors.ink}" stroke="none"/>`
      );
    }

    for (let k = 0; k < totalPts; k++) {
      const pts: Vec2[] = [];
      for (let d = 0; d <= rings; d++) pts.push(ringGrid[d][k]);
      const isCorner = k % perSide === 0;
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          isCorner ? sw * 1.45 : sw * 0.78
        )}"/>`
      );
    }

    for (let d = 0; d <= rings; d++) {
      const isInner = d === rings;
      const taper = lerp(1.75, 0.5, d / rings);
      const el = `<path d="${polylineToD(ringGrid[d], true)}" fill="none" stroke="${
        isInner && params.accentCore ? colors.spot : colors.ink
      }" stroke-width="${f(isInner ? sw * 1.55 : sw * taper)}"/>`;
      if (isInner && params.accentCore) accent.push(el);
      else primary.push(el);
    }

    if (params.accentCore) {
      const last = ringGrid[rings];
      accent.push(
        `<line x1="${f(last[0].x)}" y1="${f(last[0].y)}" x2="${f(
          last[perSide * 2].x
        )}" y2="${f(last[perSide * 2].y)}" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.85
        )}" opacity="0.9"/>`,
        `<line x1="${f(last[perSide].x)}" y1="${f(last[perSide].y)}" x2="${f(
          last[perSide * 3].x
        )}" y2="${f(last[perSide * 3].y)}" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.85
        )}" opacity="0.9"/>`
      );
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `CORRIDOR ${rings}×${totalPts}`,
    };
  }

  if (params.style === 'funnel') {
    // True 3D perspective-projected Schwarzschild / Hyperbolic Gravity Well!
    const mouthR = 1.04 * params.mouthScale;
    const throatR = mouthR * clamp(params.aperture, 0.04, 0.52);
    const wellDepth = 1.25 + (curve - 0.5) * 0.45;
    const pitchRad = clamp(32 + params.vanishY * 72, 10, 74) * DEG;
    const yawRad = params.vanishX * 55 * DEG;
    const phaseJitter = rng.range(-0.08, 0.08);
    const camDist = 3.2;
    const projScale = radius * 0.72;

    const project3D = (x: number, y: number, z: number): { p: Vec2; z: number } => {
      const r = rotateXYZ({ x, y, z }, pitchRad, yawRad, 0);
      const persp = camDist / Math.max(0.65, camDist - r.z);
      return {
        p: {
          x: cx + r.x * projScale * persp,
          y: cy + r.y * projScale * persp - radius * 0.04,
        },
        z: r.z,
      };
    };

    const ringPts: { p: Vec2; z: number }[][] = [];
    for (let rIdx = 0; rIdx <= rings; rIdx++) {
      const t = rIdx / rings;
      const rNorm = Math.pow(1 - t, curve);
      const rad = lerp(throatR, mouthR, rNorm);
      const dropY = -wellDepth * 0.38 + Math.pow(t, 1.3 + curve * 0.5) * wellDepth;
      const angOff = twistRad * Math.pow(t, 1.25) + phaseJitter;

      const row: { p: Vec2; z: number }[] = [];
      for (let k = 0; k < ribs; k++) {
        const a = (k / ribs) * Math.PI * 2 + angOff;
        row.push(project3D(Math.cos(a) * rad, dropY, Math.sin(a) * rad));
      }
      ringPts.push(row);
    }

    if (params.checkerFill) {
      const quads: { z: number; d: string }[] = [];
      for (let rIdx = 0; rIdx < rings; rIdx++) {
        for (let k = 0; k < ribs; k++) {
          if ((rIdx + k) % 2 !== 0) continue;
          const kn = (k + 1) % ribs;
          const a = ringPts[rIdx][k];
          const b = ringPts[rIdx][kn];
          const c = ringPts[rIdx + 1][kn];
          const d = ringPts[rIdx + 1][k];
          quads.push({
            z: (a.z + b.z + c.z + d.z) * 0.25,
            d: quadToD(a.p, b.p, c.p, d.p),
          });
        }
      }
      quads.sort((a, b) => a.z - b.z);
      for (const q of quads) {
        grid.push(`<path d="${q.d}" fill="${colors.ink}" stroke="none"/>`);
      }
    }

    // Optional solid singularity blackout throat disc
    if (params.solidCore) {
      const throat2d = ringPts[rings].map((pt) => pt.p);
      primary.push(
        `<path d="${polylineToD(throat2d, true)}" fill="${colors.ink}" stroke="none"/>`
      );
    }

    // Plunging geodesic ribs
    for (let k = 0; k < ribs; k++) {
      const pts = ringPts.map((row) => row[k].p);
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.85
        )}" stroke-linejoin="round"/>`
      );
    }

    // Cross-section horizon rings with bold foreground-to-throat stroke tapering
    for (let rIdx = 0; rIdx <= rings; rIdx++) {
      const isOuter = rIdx === 0;
      const isThroat = rIdx === rings;
      const taper = lerp(1.9, 0.48, Math.pow(rIdx / rings, 0.85));
      const row2d = ringPts[rIdx].map((pt) => pt.p);
      const el = `<path d="${polylineToD(row2d, true)}" fill="none" stroke="${
        isThroat && params.accentCore ? colors.spot : colors.ink
      }" stroke-width="${f(
        isOuter ? sw * 1.9 : isThroat ? sw * 1.6 : sw * taper
      )}" stroke-linejoin="round"/>`;
      if (isThroat && params.accentCore) accent.push(el);
      else primary.push(el);
    }

    if (params.accentCore) {
      const axisTop = project3D(0, -wellDepth * 0.62, 0).p;
      const axisBot = project3D(0, wellDepth * 0.72, 0).p;
      const throatCtr = project3D(0, wellDepth * 0.62, 0).p;
      accent.push(
        `<line x1="${f(axisTop.x)}" y1="${f(axisTop.y)}" x2="${f(axisBot.x)}" y2="${f(
          axisBot.y
        )}" stroke="${colors.spot}" stroke-width="${f(sw * 0.95)}" stroke-dasharray="5 4"/>`,
        `<circle cx="${f(throatCtr.x)}" cy="${f(throatCtr.y)}" r="${f(
          Math.max(4, sw * 2.3)
        )}" fill="${colors.spot}"/>`
      );
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `GRAVITY WELL ${rings}×${ribs}`,
    };
  }

  // INFINITE HORIZON TWIN-PLANE PERSPECTIVE GRID
  const halfW = innerW * 0.52 * params.mouthScale;
  const topEdge = cy - innerH * 0.48;
  const botEdge = cy + innerH * 0.48;
  const hy = clamp(vy, cy - innerH * 0.34, cy + innerH * 0.34);
  const gap = Math.max(8, innerH * params.aperture * 0.25);
  const cols = Math.max(4, ribs);

  const buildPlane = (sign: 1 | -1) => {
    const farY = hy + sign * gap;
    const nearY = sign > 0 ? botEdge : topEdge;
    const rowPts: Vec2[][] = [];
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const y = lerp(nearY, farY, Math.pow(t, 1 / Math.max(0.35, curve)));
      const depth = Math.abs(y - hy) / Math.max(1, Math.abs(nearY - hy));
      const row: Vec2[] = [];
      for (let c = 0; c <= cols; c++) {
        const u = (c / cols) * 2 - 1;
        const x =
          vx + u * halfW * (0.28 + depth * 1.45) + Math.sin(t * Math.PI) * twistRad * 32 * sign;
        row.push({ x, y });
      }
      rowPts.push(row);
    }

    if (params.checkerFill) {
      for (let r = 0; r < rings; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 !== 0) continue;
          grid.push(
            `<path d="${quadToD(
              rowPts[r][c],
              rowPts[r][c + 1],
              rowPts[r + 1][c + 1],
              rowPts[r + 1][c]
            )}" fill="${colors.ink}" stroke="none"/>`
          );
        }
      }
    }

    for (let r = 0; r <= rings; r++) {
      primary.push(
        `<path d="${polylineToD(rowPts[r])}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * lerp(1.65, 0.45, r / rings)
        )}"/>`
      );
    }
    for (let c = 0; c <= cols; c++) {
      const pts: Vec2[] = [];
      for (let r = 0; r <= rings; r++) pts.push(rowPts[r][c]);
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.85
        )}"/>`
      );
    }
  };

  buildPlane(1);
  buildPlane(-1);

  const sunR = Math.max(20, radius * 0.22);
  if (params.solidCore) {
    primary.push(
      `<circle cx="${f(vx)}" cy="${f(hy)}" r="${f(sunR * 0.72)}" fill="${colors.ink}"/>`
    );
  }

  const hLine = `<line x1="${f(cx - innerW * 0.5)}" y1="${f(hy)}" x2="${f(
    cx + innerW * 0.5
  )}" y2="${f(hy)}" stroke="${params.accentCore ? colors.spot : colors.ink}" stroke-width="${f(
    sw * 1.4
  )}"/>`;
  if (params.accentCore) {
    accent.push(hLine);
    accent.push(
      `<circle cx="${f(vx)}" cy="${f(hy)}" r="${f(sunR)}" fill="none" stroke="${
        colors.spot
      }" stroke-width="${f(sw * 1.5)}"/>`,
      `<circle cx="${f(vx)}" cy="${f(hy)}" r="${f(sw * 3)}" fill="${colors.spot}"/>`
    );
  } else {
    primary.push(hLine);
  }

  return {
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `HORIZON ${rings}×${cols}`,
  };
}
