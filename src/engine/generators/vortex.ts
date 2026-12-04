import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, VortexParams } from '../../types';
import { circleArcD, DEG, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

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
    )}" fill="none" stroke="${ink}" stroke-width="${f(sw * 1.35)}"/>`
  );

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
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { width, height, cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`vortex:${seed}`);
  const sectors = Math.max(4, Math.round(params.sectors));
  const tiers = Math.max(2, Math.round(params.tiers));
  const rMax = radius * 0.86;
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

    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rMax)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.45)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rCore)}" fill="none" stroke="${
        params.accentBand ? colors.spot : colors.ink
      }" stroke-width="${f(sw * 1.25)}"/>`
    );

    if (params.stampFrame) {
      addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
    }

    return { defs, grid, primary, accent, reticle, metaLabel: `VORTEX ${sectors}×${tiers}` };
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

    return { defs, grid, primary, accent, reticle, metaLabel: `STARBURST ${sectors} RAYS` };
  }

  if (params.mode === 'rosette') {
    // GUILLOCHÉ ROSETTE / SPIROGRAPH / TWISTED KINETIC BLADE RING
    const rosIds = ['spirograph', 'blades', 'shells'] as const;
    const explicitRos = rosIds.indexOf(params.rosetteStyle as (typeof rosIds)[number]);
    const subStyle = explicitRos >= 0 ? explicitRos : rng.int(0, 2);
    if (subStyle === 0) {
      // Spirograph orbital ellipse wreath (Orange/White R3C6, R5C7)
      const loops = Math.max(6, sectors);
      const orbitR = lerp(rCore, rMax * 0.52, 0.5);
      const rxE = rMax - orbitR;
      const ryE = rxE * Math.max(0.16, params.duty);
      for (let i = 0; i < loops; i++) {
        const a = (i / loops) * Math.PI * 2;
        const ex = cx + Math.cos(a) * orbitR;
        const ey = cy + Math.sin(a) * orbitR;
        const rotDeg = (a / DEG) + params.twist * 0.5;
        const isSpot = params.accentBand && i % Math.max(3, Math.round(loops / 4)) === 0;
        (isSpot ? accent : primary).push(
          `<ellipse cx="${f(ex)}" cy="${f(ey)}" rx="${f(rxE)}" ry="${f(
            ryE
          )}" transform="rotate(${f(rotDeg)} ${f(ex)} ${f(ey)})" fill="none" stroke="${
            isSpot ? colors.spot : colors.ink
          }" stroke-width="${f(sw * (isSpot ? 1.25 : 0.85))}"/>`
        );
      }
    } else if (subStyle === 1) {
      // Twisted Kinetic Turbine Blades (Orange/White R1C5, R2C2, R4C4, Yellow #2 R1C3)
      const blades = Math.max(8, sectors);
      const stepA = (Math.PI * 2) / blades;
      const bladeSpan = stepA * Math.max(0.25, Math.min(0.85, params.duty));
      for (let b = 0; b < blades; b++) {
        const a0 = b * stepA;
        const steps = 14;
        const edgeA: Vec2[] = [];
        const edgeB: Vec2[] = [];
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const r = lerp(rCore, rMax, Math.pow(t, exp));
          const bend = twistRad * Math.pow(t, 1.35) + Math.sin(t * Math.PI * 2) * params.warp * 0.28;
          const taper = lerp(0.55, 1.0, Math.sin(t * Math.PI));
          edgeA.push({ x: cx + Math.cos(a0 + bend) * r, y: cy + Math.sin(a0 + bend) * r });
          edgeB.unshift({
            x: cx + Math.cos(a0 + bend + bladeSpan * taper) * r,
            y: cy + Math.sin(a0 + bend + bladeSpan * taper) * r,
          });
        }
        const isSpot = params.accentBand && b % Math.max(2, Math.round(blades / 4)) === 0;
        (isSpot ? accent : primary).push(
          `<path d="${polylineToD([...edgeA, ...edgeB], true)}" fill="${
            isSpot ? colors.spot : colors.ink
          }"/>`
        );
      }
    } else {
      // Concentric Guilloché Rose-Curve Shells (hypotrochoid harmonic shells)
      const petals = Math.max(3, Math.round(sectors * 0.5));
      const shells = Math.max(3, Math.min(18, tiers));
      const steps = 260;
      for (let sh = 0; sh < shells; sh++) {
        const u = sh / Math.max(1, shells - 1);
        const rBase = lerp(rCore + rMax * 0.2, rMax * 0.82, u);
        const lobeAmp = (rMax - rCore) * 0.22 * params.duty * (0.45 + 0.55 * u);
        const phase = twistRad * u * 0.6;
        const pts: Vec2[] = [];
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const r = rBase + Math.cos(a * petals + phase) * lobeAmp;
          pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
        }
        const isSpot = params.accentBand && sh === Math.floor(shells * 0.5);
        (isSpot ? accent : primary).push(
          `<path d="${polylineToD(pts, true)}" fill="none" stroke="${
            isSpot ? colors.spot : colors.ink
          }" stroke-width="${f(sw * (isSpot ? 1.55 : 0.85))}"/>`
        );
      }
    }

    if (params.stampFrame) {
      addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
    }

    return { defs, grid, primary, accent, reticle, metaLabel: `ROSETTE ${sectors}×${tiers}` };
  }

  if (params.mode === 'knot') {
    // INTERLOCKING (p, q) TORUS KNOT WEAVE — exact integer P/Q & smooth continuous depth strands!
    const p = Math.max(2, Math.min(12, Math.round(params.knotP)));
    let q = Math.max(2, Math.min(15, Math.round(params.knotQ)));
    if (p === q) q += 1;

    // Sample high-resolution continuous curve, split cleanly at depth half-waves (2*q smooth arcs!)
    const arcCount = Math.max(8, q * 2);
    const ptsPerArc = 26;
    const totalSegs = arcCount * ptsPerArc;
    const ribbonW = Math.max(sw * 4.5, rMax * (0.055 + params.duty * 0.08));
    const haloW = ribbonW + sw * 4.2;
    const R = rMax * 0.56;
    const rTube = rMax * (0.28 + Math.abs(params.warp) * 0.12);

    const knotPt = (t: number): { x: number; y: number; z: number } => {
      const a = p * t + twistRad * 0.5;
      const b = q * t;
      const rad = R + rTube * Math.cos(b);
      return {
        x: cx + rad * Math.cos(a),
        y: cy + rad * Math.sin(a),
        z: Math.sin(b),
      };
    };

    interface KnotStrand {
      z: number;
      d: string;
      dHalo: string;
    }

    const strands: KnotStrand[] = [];
    for (let aIdx = 0; aIdx < arcCount; aIdx++) {
      const startI = aIdx * ptsPerArc;
      const pts: Vec2[] = [];
      const haloPts: Vec2[] = [];
      let zSum = 0;
      // Slight 1-sample overlap on ribbon for silky joins, trimmed 1 sample on halo so butt caps never notch
      for (let k = -1; k <= ptsPerArc + 1; k++) {
        const t = ((startI + k + totalSegs) % totalSegs) / totalSegs * Math.PI * 2;
        const pt = knotPt(t);
        pts.push({ x: pt.x, y: pt.y });
        if (k >= 0 && k <= ptsPerArc) {
          haloPts.push({ x: pt.x, y: pt.y });
          zSum += pt.z;
        }
      }
      strands.push({
        z: zSum / (ptsPerArc + 1),
        d: polylineToD(pts),
        dHalo: polylineToD(haloPts),
      });
    }
    strands.sort((a, b) => a.z - b.z);

    if (colors.paper !== null) {
      const paperBack = colors.paper;
      for (const st of strands) {
        primary.push(
          `<path d="${st.dHalo}" fill="none" stroke="${paperBack}" stroke-width="${f(
            haloW
          )}" stroke-linecap="butt" stroke-linejoin="round"/>`,
          `<path d="${st.d}" fill="none" stroke="${colors.ink}" stroke-width="${f(
            ribbonW
          )}" stroke-linecap="round" stroke-linejoin="round"/>`,
          `<path d="${st.d}" fill="none" stroke="${
            params.accentBand && st.z > 0.25 ? colors.spot : paperBack
          }" stroke-width="${f(Math.max(1.2, ribbonW - sw * 2.4))}" stroke-linecap="round" stroke-linejoin="round"/>`
        );
      }
    } else {
      // Exact per-strand SVG <mask> knockouts on transparent alpha ground
      for (let i = 0; i < strands.length; i++) {
        const st = strands[i];
        const ribbonSvg = `<path d="${st.d}" fill="none" stroke="${
          params.accentBand && st.z > 0.25 ? colors.spot : colors.ink
        }" stroke-width="${f(ribbonW * 0.78)}" stroke-linecap="round" stroke-linejoin="round"/>`;
        if (i < strands.length - 1) {
          const maskId = `geo-knot-occ-${i}`;
          const nearer = strands
            .slice(i + 1)
            .map((n) => n.dHalo)
            .join(' ');
          defs.push(
            `<mask id="${maskId}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${width}" height="${height}" fill="white"/><path d="${nearer}" fill="none" stroke="black" stroke-width="${f(
              haloW
            )}" stroke-linecap="butt" stroke-linejoin="round"/></mask>`
          );
          primary.push(`<g mask="url(#${maskId})">${ribbonSvg}</g>`);
        } else {
          primary.push(`<g>${ribbonSvg}</g>`);
        }
      }
    }

    if (params.stampFrame) {
      addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
    }

    return { defs, grid, primary, accent, reticle, metaLabel: `TORUS KNOT (${p},${q})` };
  }

  // MODULAR BRUTALIST EMBLEM FOUNDRY (4 architectural stamp archetypes)
  const sym = Math.max(3, Math.min(12, Math.round(sectors / 2)));
  const stepA = (Math.PI * 2) / sym;
  const rotOff = twistRad * 0.5;
  const embIds = ['eclipse', 'turret', 'hatched', 'monolith'] as const;
  const explicitEmb = embIds.indexOf(params.emblemStyle as (typeof embIds)[number]);
  const archetype = explicitEmb >= 0 ? explicitEmb : rng.int(0, 3);
  const archNames = ['ECLIPSE STAMP', 'TURRET SEAL', 'HATCHED BADGE', 'MONOLITH RING'];

  if (archetype === 0) {
    const outerR = rMax * 0.96;
    const midR = lerp(rCore, outerR, 0.58);
    const a0 = rotOff - Math.PI * 0.5;
    const a1 = a0 + Math.PI;
    const sx = cx + Math.cos(a0) * outerR;
    const sy = cy + Math.sin(a0) * outerR;
    const ex = cx + Math.cos(a1) * outerR;
    const ey = cy + Math.sin(a1) * outerR;
    primary.push(
      `<path d="M${f(sx)} ${f(sy)}A${f(outerR)} ${f(outerR)} 0 0 1 ${f(ex)} ${f(ey)}Z" fill="${
        colors.ink
      }"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(outerR)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 2.2)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(midR)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.4)}"/>`
    );

    const barCount = Math.max(3, Math.min(8, Math.round(tiers * 0.45)));
    for (let i = 0; i < barCount; i++) {
      const u = (i + 0.5) / barCount;
      const barY = lerp(cy - midR * 0.82, cy + midR * 0.82, u);
      const chord = Math.sqrt(Math.max(0, midR * midR - Math.pow(barY - cy, 2)));
      const barH = Math.max(sw * 1.6, ((midR * 1.35) / barCount) * params.duty);
      const xStart = cx - chord;
      const wBar = chord * 0.92;
      const isSpot = params.accentBand && i === Math.floor(barCount * 0.5);
      (isSpot ? accent : primary).push(
        `<rect x="${f(xStart)}" y="${f(barY - barH * 0.5)}" width="${f(wBar)}" height="${f(
          barH
        )}" fill="${isSpot ? colors.spot : colors.ink}"/>`
      );
    }

    const offX = cx + Math.cos(rotOff) * rCore * 1.1;
    const offY = cy + Math.sin(rotOff) * rCore * 1.1;
    accent.push(
      `<circle cx="${f(offX)}" cy="${f(offY)}" r="${f(Math.max(16, rCore * 0.95))}" fill="${
        params.accentBand ? colors.spot : colors.ink
      }"/>`,
      `<path d="M${f(cx - outerR * 1.04)} ${f(cy)}H${f(cx + outerR * 1.04)}M${f(cx)} ${f(
        cy - outerR * 1.04
      )}V${f(cy + outerR * 1.04)}" fill="none" stroke="${
        params.accentBand ? colors.spot : colors.ink
      }" stroke-width="${f(sw * 1.1)}"/>`
    );
  } else if (archetype === 2) {
    const hatchId = `geo-emblem-hatch-${seed.replace(/[^a-z0-9]/gi, '')}`;
    const hatchSectors: string[] = [];
    for (let s = 0; s < sym; s++) {
      const aMid = rotOff + s * stepA;
      const halfSpan = stepA * 0.45 * params.duty;
      const d = annularSectorD(
        cx,
        cy,
        rCore,
        rMax * 0.92,
        aMid - halfSpan,
        aMid + halfSpan,
        aMid - halfSpan,
        aMid + halfSpan
      );
      if (s % 2 === 0) {
        hatchSectors.push(`<path d="${d}"/>`);
        primary.push(`<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="${f(sw * 1.5)}"/>`);
      } else {
        const isSpot = params.accentBand && s === 1;
        (isSpot ? accent : primary).push(
          `<path d="${d}" fill="${isSpot ? colors.spot : colors.ink}"/>`
        );
      }
    }
    defs.push(`<clipPath id="${hatchId}">${hatchSectors.join('')}</clipPath>`);

    const step = Math.max(8, (rMax * 2) / Math.max(14, tiers * 2.4));
    const hatchLines: string[] = [];
    for (let offset = -rMax * 2; offset <= rMax * 2; offset += step) {
      hatchLines.push(
        `<line x1="${f(cx + offset - rMax)}" y1="${f(cy - rMax)}" x2="${f(
          cx + offset + rMax
        )}" y2="${f(cy + rMax)}" stroke="${colors.ink}" stroke-width="${f(sw * 1.05)}"/>`
      );
    }
    grid.push(`<g clip-path="url(#${hatchId})">${hatchLines.join('')}</g>`);

    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rMax)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 2.1)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rCore)}" fill="none" stroke="${
        params.accentBand ? colors.spot : colors.ink
      }" stroke-width="${f(sw * 1.7)}"/>`
    );
  } else if (archetype === 3) {
    const bandCount = Math.max(3, Math.min(6, Math.round(tiers * 0.4)));
    for (let b = 0; b < bandCount; b++) {
      const r0 = lerp(Math.max(rCore, rMax * 0.2), rMax * 0.88, b / bandCount);
      const r1 = r0 + ((rMax * 0.58) / bandCount) * params.duty;
      const aStart = rotOff + rng.range(0, Math.PI * 2);
      const span = Math.PI * (0.45 + rng.next() * 0.95);
      const d = annularSectorD(cx, cy, r0, r1, aStart, aStart + span, aStart, aStart + span);
      const isSpot = params.accentBand && b === bandCount - 1;
      (isSpot ? accent : primary).push(`<path d="${d}" fill="${isSpot ? colors.spot : colors.ink}"/>`);
      grid.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f((r0 + r1) * 0.5)}" fill="none" stroke="${
          colors.ink
        }" stroke-width="${f(sw * 0.65)}" stroke-dasharray="4 6" opacity="0.65"/>`
      );
    }
    const barA = rotOff + Math.PI * 0.25;
    const bx = Math.cos(barA) * rMax * 1.04;
    const by = Math.sin(barA) * rMax * 1.04;
    accent.push(
      `<line x1="${f(cx - bx)}" y1="${f(cy - by)}" x2="${f(cx + bx)}" y2="${f(
        cy + by
      )}" stroke="${params.accentBand ? colors.spot : colors.ink}" stroke-width="${f(sw * 1.4)}"/>`,
      `<circle cx="${f(cx + bx * 0.82)}" cy="${f(cy + by * 0.82)}" r="${f(sw * 3.4)}" fill="${
        params.accentBand ? colors.spot : colors.ink
      }"/>`
    );
    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rMax)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.5)}"/>`
    );
  } else {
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

    const moduleTiers = Math.max(2, Math.min(7, Math.round(tiers * 0.45)));
    for (let t = 0; t < moduleTiers; t++) {
      const u0 = t / moduleTiers;
      const u1 = (t + 0.72) / moduleTiers;
      const r0 = lerp(Math.max(rCore, rMax * 0.16), rMax * 0.9, u0);
      const r1 = lerp(Math.max(rCore, rMax * 0.16), rMax * 0.9, u1);
      const useFill = t % 2 === 0;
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
      `<path d="${circleArcD(cx, cy, innerR, rotOff, rotOff + Math.PI * 1.5)}" fill="none" stroke="${coreCol}" stroke-width="${f(
        sw * 2.0
      )}"/>`,
      `<path d="M${f(cx - innerR * 0.65)} ${f(cy)}H${f(cx + innerR * 0.65)}M${f(cx)} ${f(
        cy - innerR * 0.65
      )}V${f(cy + innerR * 0.65)}" fill="none" stroke="${coreCol}" stroke-width="${f(sw * 1.4)}"/>`
    );
  }

  if (params.stampFrame) {
    addStampBorder(reticle, cx, cy, rMax, sw, colors.ink, colors.spot, params.accentBand);
  }

  return { defs, grid, primary, accent, reticle, metaLabel: `${archNames[archetype]} ${sym}-FOLD` };
}
