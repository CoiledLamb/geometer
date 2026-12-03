import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, RadarParams } from '../../types';
import { circleArcD, DEG, f, GeneratorContext, polylineToD, Vec2 } from '../math';

export function generateRadar(params: RadarParams, ctx: GeneratorContext): GeneratedLayers {
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`radar:${seed}`);
  const rings = Math.max(2, Math.round(params.rings));
  const spokes = Math.max(2, Math.round(params.spokes));
  const r = radius * 0.86;
  const sweepRad = params.sweepAngle * DEG;
  const spanRad = params.sweepSpan * DEG;
  const hair = Math.max(0.6, sw * 0.65);

  const addDegreeRing = () => {
    const tickCount = 72;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2 - Math.PI * 0.5;
      const major = i % 6 === 0;
      const cardinal = i % 18 === 0;
      const r0 = r * (cardinal ? 1.01 : major ? 1.02 : 1.035);
      const r1 = r * (cardinal ? 1.11 : major ? 1.08 : 1.06);
      reticle.push(
        `<line x1="${f(cx + Math.cos(a) * r0)}" y1="${f(cy + Math.sin(a) * r0)}" x2="${f(
          cx + Math.cos(a) * r1
        )}" y2="${f(cy + Math.sin(a) * r1)}" stroke="${
          cardinal && params.accentSweep ? colors.spot : colors.ink
        }" stroke-width="${f(cardinal ? sw * 1.15 : hair)}"/>`
      );
    }
    const labels: [string, number][] = [
      ['000°', -Math.PI * 0.5],
      ['090°', 0],
      ['180°', Math.PI * 0.5],
      ['270°', Math.PI],
    ];
    const labelR = r * 1.17;
    for (const [txt, ang] of labels) {
      const lx = cx + Math.cos(ang) * labelR;
      const ly = cy + Math.sin(ang) * labelR;
      reticle.push(
        `<text x="${f(lx)}" y="${f(ly)}" fill="${colors.ink}" font-family="'IBM Plex Mono', monospace" font-size="${f(
          Math.max(10, radius * 0.032)
        )}" font-weight="600" letter-spacing="1.2" text-anchor="middle" dominant-baseline="central">${txt}</text>`
      );
    }
  };

  if (params.mode === 'polar') {
    // Concentric range rings
    for (let i = 1; i <= rings; i++) {
      const ri = (i / rings) * r;
      grid.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(ri)}" fill="none" stroke="${
          i === rings ? colors.ink : colors.muted
        }" stroke-width="${f(i === rings ? sw * 1.3 : hair)}" opacity="${
          i === rings ? '1' : '0.68'
        }"/>`
      );
    }

    // Azimuth spokes
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2 - Math.PI * 0.5;
      grid.push(
        `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(cx + Math.cos(a) * r)}" y2="${f(
          cy + Math.sin(a) * r
        )}" stroke="${colors.muted}" stroke-width="${f(hair)}" opacity="0.52"/>`
      );
    }

    // Radar sweep sector wedge
    if (params.accentSweep) {
      const a0 = sweepRad - Math.PI * 0.5;
      const a1 = a0 + spanRad;
      const x0 = cx + Math.cos(a0) * r;
      const y0 = cy + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r;
      const y1 = cy + Math.sin(a1) * r;
      const large = spanRad > Math.PI ? 1 : 0;
      accent.push(
        `<path d="M${f(cx)} ${f(cy)}L${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${large} 1 ${f(
          x1
        )} ${f(y1)}Z" fill="${colors.spot}" opacity="0.16"/>`,
        `<path d="${circleArcD(cx, cy, r, a0, a1)}" fill="none" stroke="${
          colors.spot
        }" stroke-width="${f(sw * 1.85)}"/>`,
        `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${
          colors.spot
        }" stroke-width="${f(sw * 1.35)}"/>`
      );
    }

    // Plotted deterministic polar data polygon
    const ptsN = Math.max(3, Math.round(params.dataPoints));
    const polyPts: Vec2[] = [];
    const innerPts: Vec2[] = [];
    for (let i = 0; i < ptsN; i++) {
      const a = (i / ptsN) * Math.PI * 2 + sweepRad * 0.35 - Math.PI * 0.5;
      const mag = r * (0.28 + rng.next() * 0.64);
      polyPts.push({ x: cx + Math.cos(a) * mag, y: cy + Math.sin(a) * mag });
      innerPts.push({ x: cx + Math.cos(a) * mag * 0.56, y: cy + Math.sin(a) * mag * 0.56 });
    }

    primary.push(
      `<path d="${polylineToD(polyPts, true)}" fill="${colors.ink}" fill-opacity="0.1" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.55)}" stroke-linejoin="miter"/>`,
      `<path d="${polylineToD(innerPts, true)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
        sw * 0.85
      )}" stroke-dasharray="5 4"/>`
    );

    for (let i = 0; i < polyPts.length; i++) {
      const pt = polyPts[i];
      const highlight = i === 0 && params.accentSweep;
      (highlight ? accent : primary).push(
        `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r="${f(sw * 2.2)}" fill="${
          highlight ? colors.spot : colors.ink
        }"/>`
      );
    }

    if (params.ticks) addDegreeRing();

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `POLAR ${rings}R · ${ptsN} PTS`,
    };
  }

  if (params.mode === 'reticle') {
    // Optical Rangefinder & Precision Sighting Reticle
    const tx = cx + Math.cos(sweepRad) * params.offset * r * 0.85;
    const ty = cy + Math.sin(sweepRad) * params.offset * r * 0.85;

    // Concentric segmented sighting rings
    for (let i = 1; i <= rings; i++) {
      const ri = (i / rings) * r;
      if (i % 2 === 0 && i < rings) {
        const segCount = Math.max(4, Math.min(12, Math.round(spokes / 2)));
        const segStep = (Math.PI * 2) / segCount;
        for (let k = 0; k < segCount; k++) {
          const a0 = k * segStep + sweepRad * 0.25 + segStep * 0.14;
          const a1 = (k + 1) * segStep + sweepRad * 0.25 - segStep * 0.14;
          primary.push(
            `<path d="${circleArcD(cx, cy, ri, a0, a1)}" fill="none" stroke="${
              colors.ink
            }" stroke-width="${f(sw * (i === rings - 1 ? 1.5 : 0.9))}"/>`
          );
        }
      } else {
        primary.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(ri)}" fill="none" stroke="${
            colors.ink
          }" stroke-width="${f(i === rings ? sw * 1.4 : sw * 0.78)}"/>`
        );
      }
    }

    // Calibrated cardinal & diagonal hairlines with vernier tick marks
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const major = s % Math.max(1, Math.round(spokes / 4)) === 0;
      const innerGap = major ? r * 0.12 : r * 0.45;
      const outerReach = major ? r * 1.12 : r;
      primary.push(
        `<line x1="${f(cx + Math.cos(a) * innerGap)}" y1="${f(cy + Math.sin(a) * innerGap)}" x2="${f(
          cx + Math.cos(a) * outerReach
        )}" y2="${f(cy + Math.sin(a) * outerReach)}" stroke="${colors.ink}" stroke-width="${f(
          major ? sw * 1.15 : hair
        )}"/>`
      );
    }

    // Vernier rangefinder cross-ticks along main axes
    const vernierSteps = 10;
    for (let v = 1; v < vernierSteps; v++) {
      const d = (v / vernierSteps) * r * 0.92;
      const tLen = v % 2 === 0 ? 9 : 4.5;
      reticle.push(
        `<line x1="${f(cx + d)}" y1="${f(cy - tLen)}" x2="${f(cx + d)}" y2="${f(cy + tLen)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
        `<line x1="${f(cx - d)}" y1="${f(cy - tLen)}" x2="${f(cx - d)}" y2="${f(cy + tLen)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
        `<line x1="${f(cx - tLen)}" y1="${f(cy + d)}" x2="${f(cx + tLen)}" y2="${f(cy + d)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
        `<line x1="${f(cx - tLen)}" y1="${f(cy - d)}" x2="${f(cx + tLen)}" y2="${f(cy - d)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`
      );
    }

    // Offset target acquisition lock bracket (spot accent)
    const lockR = r * 0.16;
    const bLen = lockR * 0.45;
    const lockCol = params.accentSweep ? colors.spot : colors.ink;
    accent.push(
      `<circle cx="${f(tx)}" cy="${f(ty)}" r="${f(lockR * 0.48)}" fill="none" stroke="${lockCol}" stroke-width="${f(sw * 1.3)}"/>`,
      `<circle cx="${f(tx)}" cy="${f(ty)}" r="${f(sw * 2)}" fill="${lockCol}"/>`,
      `<path d="M${f(tx - lockR)} ${f(ty - lockR + bLen)}V${f(ty - lockR)}H${f(tx - lockR + bLen)}M${f(
        tx + lockR - bLen
      )} ${f(ty - lockR)}H${f(tx + lockR)}V${f(ty - lockR + bLen)}M${f(tx + lockR)} ${f(
        ty + lockR - bLen
      )}V${f(ty + lockR)}H${f(tx + lockR - bLen)}M${f(tx - lockR + bLen)} ${f(ty + lockR)}H${f(
        tx - lockR
      )}V${f(ty + lockR - bLen)}" fill="none" stroke="${lockCol}" stroke-width="${f(sw * 1.4)}"/>`
    );

    if (params.ticks) addDegreeRing();

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `RETICLE ${rings}R · ${spokes}AX`,
    };
  }

  // DUAL-CENTER CONCENTRIC MOIRÉ INTERFERENCE ARRAY
  const sep = Math.max(0.05, params.offset) * r;
  const dx = Math.cos(sweepRad) * sep;
  const dy = Math.sin(sweepRad) * sep;
  const c1: Vec2 = { x: cx - dx, y: cy - dy };
  const c2: Vec2 = { x: cx + dx, y: cy + dy };
  const maxR = r * 0.88;

  for (let i = 1; i <= rings; i++) {
    const ri = (i / rings) * maxR;
    primary.push(
      `<circle cx="${f(c1.x)}" cy="${f(c1.y)}" r="${f(ri)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.92)}"/>`,
      `<circle cx="${f(c2.x)}" cy="${f(c2.y)}" r="${f(ri)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.92)}"/>`
    );
  }

  // Optional radial phase rays from both centers when spokes > 4
  const rayCount = Math.min(24, spokes);
  for (let s = 0; s < rayCount; s++) {
    const a = (s / rayCount) * Math.PI * 2;
    grid.push(
      `<line x1="${f(c1.x)}" y1="${f(c1.y)}" x2="${f(c1.x + Math.cos(a) * maxR)}" y2="${f(
        c1.y + Math.sin(a) * maxR
      )}" stroke="${colors.muted}" stroke-width="${f(hair * 0.85)}" opacity="0.32"/>`,
      `<line x1="${f(c2.x)}" y1="${f(c2.y)}" x2="${f(c2.x + Math.cos(a) * maxR)}" y2="${f(
        c2.y + Math.sin(a) * maxR
      )}" stroke="${colors.muted}" stroke-width="${f(hair * 0.85)}" opacity="0.32"/>`
    );
  }

  // Center-to-center interference baseline & focal nodes
  const col = params.accentSweep ? colors.spot : colors.ink;
  accent.push(
    `<line x1="${f(c1.x)}" y1="${f(c1.y)}" x2="${f(c2.x)}" y2="${f(c2.y)}" stroke="${col}" stroke-width="${f(
      sw * 1.4
    )}"/>`,
    `<circle cx="${f(c1.x)}" cy="${f(c1.y)}" r="${f(sw * 2.6)}" fill="${col}"/>`,
    `<circle cx="${f(c2.x)}" cy="${f(c2.y)}" r="${f(sw * 2.6)}" fill="${col}"/>`
  );

  if (params.ticks) addDegreeRing();

  return {
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `MOIRÉ ${rings}×2 RINGS`,
  };
}
