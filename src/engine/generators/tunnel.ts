import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, TunnelParams } from '../../types';
import { DEG, f, GeneratorContext, lerp, polylineToD, quadToD, Vec2 } from '../math';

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
    const minScale = Math.max(0.03, Math.min(0.6, params.aperture));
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

    // Optional alternating checker quads on walls/floor/ceiling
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

    // Radial corridor ribs
    for (let k = 0; k < totalPts; k++) {
      const pts: Vec2[] = [];
      for (let d = 0; d <= rings; d++) pts.push(ringGrid[d][k]);
      const isCorner = k % perSide === 0;
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          isCorner ? sw * 1.25 : sw * 0.78
        )}"/>`
      );
    }

    // Receding rectangular frames
    for (let d = 0; d <= rings; d++) {
      const isInner = d === rings;
      const el = `<path d="${polylineToD(ringGrid[d], true)}" fill="none" stroke="${
        isInner && params.accentCore ? colors.spot : colors.ink
      }" stroke-width="${f(isInner ? sw * 1.45 : sw * lerp(1.2, 0.65, d / rings))}"/>`;
      if (isInner && params.accentCore) accent.push(el);
      else primary.push(el);
    }

    if (params.accentCore) {
      const last = ringGrid[rings];
      accent.push(
        `<line x1="${f(last[0].x)}" y1="${f(last[0].y)}" x2="${f(
          last[perSide * 2].x
        )}" y2="${f(last[perSide * 2].y)}" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.75
        )}" opacity="0.85"/>`,
        `<line x1="${f(last[perSide].x)}" y1="${f(last[perSide].y)}" x2="${f(
          last[perSide * 3].x
        )}" y2="${f(last[perSide * 3].y)}" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.75
        )}" opacity="0.85"/>`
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
    // Hyperbolic Black-Hole Gravity Well Wireframe!
    const mouthR = radius * 0.94 * params.mouthScale;
    const throatR = mouthR * Math.max(0.04, params.aperture);
    const tiltY = 0.44 + Math.abs(params.vanishY) * 0.55;
    const wellDepth = innerH * (0.48 + (curve - 0.5) * 0.14);
    const topY = cy - wellDepth * 0.34;
    const phaseJitter = rng.range(-0.08, 0.08);

    const ringPts: Vec2[][] = [];
    for (let rIdx = 0; rIdx <= rings; rIdx++) {
      const t = rIdx / rings;
      // Exponential hyperbolic drop: wide rim -> plunging narrow throat
      const rNorm = Math.pow(1 - t, curve);
      const rad = lerp(throatR, mouthR, rNorm);
      const drop = Math.pow(t, 1.35 + curve * 0.45) * wellDepth;
      const rcx = lerp(cx, vx, Math.pow(t, 1.2));
      const rcy = topY + drop;
      const squish = lerp(tiltY, tiltY * 0.72, t);
      const angOff = twistRad * Math.pow(t, 1.3) + phaseJitter;

      const row: Vec2[] = [];
      for (let k = 0; k < ribs; k++) {
        const a = (k / ribs) * Math.PI * 2 + angOff;
        row.push({
          x: rcx + Math.cos(a) * rad,
          y: rcy + Math.sin(a) * rad * squish,
        });
      }
      ringPts.push(row);
    }

    if (params.checkerFill) {
      for (let rIdx = 0; rIdx < rings; rIdx++) {
        for (let k = 0; k < ribs; k++) {
          if ((rIdx + k) % 2 !== 0) continue;
          const kn = (k + 1) % ribs;
          grid.push(
            `<path d="${quadToD(
              ringPts[rIdx][k],
              ringPts[rIdx][kn],
              ringPts[rIdx + 1][kn],
              ringPts[rIdx + 1][k]
            )}" fill="${colors.ink}" stroke="none"/>`
          );
        }
      }
    }

    // Radial plunging geodesics
    for (let k = 0; k < ribs; k++) {
      const pts: Vec2[] = [];
      for (let rIdx = 0; rIdx <= rings; rIdx++) pts.push(ringPts[rIdx][k]);
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.85
        )}"/>`
      );
    }

    // Cross-section horizon rings
    for (let rIdx = 0; rIdx <= rings; rIdx++) {
      const isOuter = rIdx === 0;
      const isThroat = rIdx === rings;
      const el = `<path d="${polylineToD(ringPts[rIdx], true)}" fill="none" stroke="${
        isThroat && params.accentCore ? colors.spot : colors.ink
      }" stroke-width="${f(
        isOuter ? sw * 1.4 : isThroat ? sw * 1.5 : sw * lerp(1.1, 0.7, rIdx / rings)
      )}"/>`;
      if (isThroat && params.accentCore) accent.push(el);
      else primary.push(el);
    }

    if (params.accentCore) {
      // Singularity axis plumb line
      const throatY = topY + wellDepth;
      accent.push(
        `<line x1="${f(vx)}" y1="${f(topY - radius * 0.28)}" x2="${f(vx)}" y2="${f(
          throatY + 26
        )}" stroke="${colors.spot}" stroke-width="${f(sw * 0.9)}" stroke-dasharray="5 4"/>`,
        `<circle cx="${f(vx)}" cy="${f(throatY)}" r="${f(Math.max(4, sw * 2.2))}" fill="${
          colors.spot
        }"/>`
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
  const hy = clampVal(vy, cy - innerH * 0.34, cy + innerH * 0.34);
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
        const x = vx + u * halfW * (0.28 + depth * 1.45) + Math.sin(t * Math.PI) * twistRad * 32 * sign;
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
          sw * lerp(1.2, 0.55, r / rings)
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

  // Razor horizon line & optional spot beacon sun
  const hLine = `<line x1="${f(cx - innerW * 0.5)}" y1="${f(hy)}" x2="${f(
    cx + innerW * 0.5
  )}" y2="${f(hy)}" stroke="${params.accentCore ? colors.spot : colors.ink}" stroke-width="${f(
    sw * 1.3
  )}"/>`;
  if (params.accentCore) {
    accent.push(hLine);
    const sunR = Math.max(18, radius * 0.22);
    accent.push(
      `<circle cx="${f(vx)}" cy="${f(hy)}" r="${f(sunR)}" fill="none" stroke="${
        colors.spot
      }" stroke-width="${f(sw * 1.4)}"/>`,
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

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
