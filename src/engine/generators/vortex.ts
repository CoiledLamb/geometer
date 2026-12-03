import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, VortexParams } from '../../types';
import { DEG, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

function annularSectorD(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a00: number,
  a01: number,
  a10: number,
  a11: number
): string {
  // Sample smoothly along radial edges when twisted so spiral arcs stay razor-clean
  const steps = 6;
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = lerp(r0, r1, t);
    const a = lerp(a00, a10, t);
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const a = lerp(a10, a11, t);
    pts.push({ x: cx + Math.cos(a) * r1, y: cy + Math.sin(a) * r1 });
  }
  for (let i = 1; i <= steps; i++) {
    const t = 1 - i / steps;
    const r = lerp(r0, r1, t);
    const a = lerp(a01, a11, t);
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  for (let i = 1; i < steps; i++) {
    const t = 1 - i / steps;
    const a = lerp(a00, a01, t);
    pts.push({ x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0 });
  }
  return polylineToD(pts, true);
}

function addStampBorder(
  reticle: string[],
  cx: number,
  cy: number,
  r: number,
  sw: number,
  ink: string,
  spot: string,
  useAccent: boolean
): void {
  const half = r * 1.07;
  const x0 = cx - half;
  const y0 = cy - half;
  const size = half * 2;
  const crop = 16;

  reticle.push(
    `<rect x="${f(x0)}" y="${f(y0)}" width="${f(size)}" height="${f(
      size
    )}" fill="none" stroke="${ink}" stroke-width="${f(sw * 1.3)}"/>`
  );

  // Corner registration targets
  const corners: [number, number][] = [
    [x0, y0],
    [x0 + size, y0],
    [x0 + size, y0 + size],
    [x0, y0 + size],
  ];
  for (const [kx, ky] of corners) {
    const sx = kx < cx ? -1 : 1;
    const sy = ky < cy ? -1 : 1;
    reticle.push(
      `<line x1="${f(kx + sx * 6)}" y1="${f(ky)}" x2="${f(kx + sx * (6 + crop))}" y2="${f(
        ky
      )}" stroke="${useAccent ? spot : ink}" stroke-width="${f(sw * 0.9)}"/>`,
      `<line x1="${f(kx)}" y1="${f(ky + sy * 6)}" x2="${f(kx)}" y2="${f(
        ky + sy * (6 + crop)
      )}" stroke="${useAccent ? spot : ink}" stroke-width="${f(sw * 0.9)}"/>`
    );
  }
}

export function generateVortex(params: VortexParams, ctx: GeneratorContext): GeneratedLayers {
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`vortex:${seed}`);
  const sectors = Math.max(4, Math.round(params.sectors));
  const tiers = Math.max(2, Math.round(params.tiers));
  const rMax = radius * 0.88;
  const rCore = rMax * Math.max(0.02, Math.min(0.6, params.coreRatio));
  const twistRad = params.twist * DEG;
  const exp = Math.pow(2.2, params.warp);

  if (params.mode === 'spiral-checker') {
    const stepA = (Math.PI * 2) / sectors;
    const accentTier = Math.max(1, Math.floor(tiers * 0.65));

    for (let t = 0; t < tiers; t++) {
      const u0 = t / tiers;
      const u1 = (t + 1) / tiers;
      const r0 = lerp(rCore, rMax, Math.pow(u0, exp));
      const r1 = lerp(rCore, rMax, Math.pow(u1, exp));
      const tw0 = twistRad * Math.pow(u0, 1.15);
      const tw1 = twistRad * Math.pow(u1, 1.15);

      for (let s = 0; s < sectors; s++) {
        if ((s + t) % 2 !== 0) continue;
        const span = stepA * Math.max(0.25, Math.min(1.0, params.duty * 1.95));
        const aBase = s * stepA;
        const d = annularSectorD(
          cx,
          cy,
          r0,
          r1,
          aBase + tw0,
          aBase + span + tw0,
          aBase + tw1,
          aBase + span + tw1
        );
        const isSpot = params.accentBand && t === accentTier;
        (isSpot ? accent : primary).push(`<path d="${d}" fill="${isSpot ? colors.spot : colors.ink}"/>`);
      }
    }

    // Crisp outer rim & inner aperture ring
    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rMax)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.4)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rCore)}" fill="none" stroke="${
        params.accentBand ? colors.spot : colors.ink
      }" stroke-width="${f(sw * 1.25)}"/>`
    );

    if (params.stampFrame) {
      addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `VORTEX ${sectors}×${tiers}`,
    };
  }

  if (params.mode === 'starburst') {
    const stepA = (Math.PI * 2) / sectors;
    const baseHalf = stepA * 0.5 * params.duty;
    const tipHalf = baseHalf * Math.max(0.04, 0.28 + params.warp * 0.22);

    for (let s = 0; s < sectors; s++) {
      const a0 = s * stepA;
      const alt = s % 2 === 1;
      const rIn = alt ? lerp(rCore, rMax, 0.14) : rCore;
      const rOut = alt ? rMax * lerp(0.76, 0.96, params.duty) : rMax;
      const aIn0 = a0 - baseHalf;
      const aIn1 = a0 + baseHalf;
      const aOut0 = a0 + twistRad * 0.35 - tipHalf;
      const aOut1 = a0 + twistRad * 0.35 + tipHalf;

      const pts: Vec2[] = [
        { x: cx + Math.cos(aIn0) * rIn, y: cy + Math.sin(aIn0) * rIn },
        { x: cx + Math.cos(aOut0) * rOut, y: cy + Math.sin(aOut0) * rOut },
        { x: cx + Math.cos(aOut1) * rOut, y: cy + Math.sin(aOut1) * rOut },
        { x: cx + Math.cos(aIn1) * rIn, y: cy + Math.sin(aIn1) * rIn },
      ];
      const isSpot = params.accentBand && s % Math.max(2, Math.round(sectors / 4)) === 0;
      (isSpot ? accent : primary).push(
        `<path d="${polylineToD(pts, true)}" fill="${isSpot ? colors.spot : colors.ink}"/>`
      );
    }

    // Stepped concentric aperture rings slicing through the burst
    const ringCount = Math.max(1, Math.min(6, Math.round(tiers * 0.35)));
    for (let k = 0; k < ringCount; k++) {
      const rk = lerp(rCore * 1.15, rMax * 0.92, k / Math.max(1, ringCount));
      grid.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rk)}" fill="none" stroke="${
          k === 0 && params.accentBand ? colors.spot : colors.ink
        }" stroke-width="${f(sw * (k === 0 ? 1.5 : 0.85))}" stroke-dasharray="${
          k % 2 === 1 ? '8 5' : ''
        }"/>`
      );
    }

    if (rCore > 12) {
      accent.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rCore * 0.52)}" fill="${
          params.accentBand ? colors.spot : colors.ink
        }"/>`
      );
    }

    if (params.stampFrame) {
      addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `STARBURST ${sectors} RAYS`,
    };
  }

  // MODULAR BRUTALIST EMBLEM / GRAPHIC STAMP
  const sym = Math.max(3, Math.min(12, Math.round(sectors / 2)));
  const stepA = (Math.PI * 2) / sym;
  const rotOff = twistRad * 0.5;
  const motifType = rng.int(0, 2);

  // Outer chamfered architectural frame polygon
  const outerPoly: Vec2[] = [];
  for (let i = 0; i < sym; i++) {
    const a = rotOff + i * stepA;
    outerPoly.push({ x: cx + Math.cos(a) * rMax, y: cy + Math.sin(a) * rMax });
  }
  primary.push(
    `<path d="${polylineToD(outerPoly, true)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
      sw * 2.1
    )}"/>`
  );

  // Layered concentric geometric modules
  const moduleTiers = Math.max(2, Math.min(7, Math.round(tiers * 0.45)));
  for (let t = 0; t < moduleTiers; t++) {
    const u0 = t / moduleTiers;
    const u1 = (t + 0.72) / moduleTiers;
    const r0 = lerp(Math.max(rCore, rMax * 0.16), rMax * 0.9, u0);
    const r1 = lerp(Math.max(rCore, rMax * 0.16), rMax * 0.9, u1);
    const useFill = (t + motifType) % 2 === 0;
    const isSpot = params.accentBand && t === Math.floor(moduleTiers * 0.5);
    const col = isSpot ? colors.spot : colors.ink;

    for (let s = 0; s < sym; s++) {
      if (t % 2 === 1 && s % 2 === 1 && sym % 2 === 0) continue;
      const aMid = rotOff + s * stepA + (t % 2 === 1 ? stepA * 0.5 : 0);
      const halfSpan = stepA * 0.46 * params.duty;
      const d = annularSectorD(
        cx,
        cy,
        r0,
        r1,
        aMid - halfSpan,
        aMid + halfSpan,
        aMid - halfSpan * (0.65 + params.warp * 0.35),
        aMid + halfSpan * (0.65 + params.warp * 0.35)
      );
      if (useFill) {
        (isSpot ? accent : primary).push(`<path d="${d}" fill="${col}"/>`);
      } else {
        (isSpot ? accent : primary).push(
          `<path d="${d}" fill="none" stroke="${col}" stroke-width="${f(sw * 1.35)}"/>`
        );
      }
    }
  }

  // Structural radial crossbars & core insignia
  for (let s = 0; s < sym; s++) {
    const a = rotOff + s * stepA;
    grid.push(
      `<line x1="${f(cx + Math.cos(a) * rCore)}" y1="${f(cy + Math.sin(a) * rCore)}" x2="${f(
        cx + Math.cos(a) * rMax
      )}" y2="${f(cy + Math.sin(a) * rMax)}" stroke="${colors.ink}" stroke-width="${f(
        sw * 0.9
      )}"/>`
    );
  }

  const coreCol = params.accentBand ? colors.spot : colors.ink;
  const innerR = Math.max(16, rCore * 0.9);
  accent.push(
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(innerR)}" fill="none" stroke="${coreCol}" stroke-width="${f(
      sw * 1.8
    )}"/>`,
    `<path d="M${f(cx - innerR * 0.65)} ${f(cy)}H${f(cx + innerR * 0.65)}M${f(cx)} ${f(
      cy - innerR * 0.65
    )}V${f(cy + innerR * 0.65)}" fill="none" stroke="${coreCol}" stroke-width="${f(sw * 1.4)}"/>`
  );

  if (params.stampFrame) {
    addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
  }

  return {
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `EMBLEM ${sym}-FOLD`,
  };
}
