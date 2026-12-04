import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, RadarParams } from '../../types';
import { circleArcD, clamp, DEG, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

function annularRingD(cx: number, cy: number, rIn: number, rOut: number): string {
  // Evenodd concentric ring path (works cleanly on BOTH opaque paper and transparent alpha ground!)
  const outer = `M${f(cx + rOut)} ${f(cy)}A${f(rOut)} ${f(rOut)} 0 1 0 ${f(cx - rOut)} ${f(
    cy
  )}A${f(rOut)} ${f(rOut)} 0 1 0 ${f(cx + rOut)} ${f(cy)}Z`;
  if (rIn <= 0.5) return outer;
  const inner = `M${f(cx + rIn)} ${f(cy)}A${f(rIn)} ${f(rIn)} 0 1 1 ${f(cx - rIn)} ${f(
    cy
  )}A${f(rIn)} ${f(rIn)} 0 1 1 ${f(cx + rIn)} ${f(cy)}Z`;
  return `${outer} ${inner}`;
}

export function generateRadar(params: RadarParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`radar:${seed}`);
  const rings = Math.max(2, Math.round(params.rings));
  const spokes = Math.max(2, Math.round(params.spokes));
  const r = radius * (params.ticks ? 0.79 : 0.84);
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
    const labelR = r * 1.15;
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
    // HARMONIC POLAR INSTRUMENT & STEPPED PERIMETER TELEMETRY HISTOGRAM!
    for (let i = 1; i <= rings; i++) {
      const ri = (i / rings) * r;
      grid.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(ri)}" fill="none" stroke="${
          i === rings ? colors.ink : colors.muted
        }" stroke-width="${f(i === rings ? sw * 1.35 : hair)}" opacity="${
          i === rings ? '1' : '0.62'
        }"/>`
      );
    }

    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2 - Math.PI * 0.5;
      grid.push(
        `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(cx + Math.cos(a) * r)}" y2="${f(
          cy + Math.sin(a) * r
        )}" stroke="${colors.muted}" stroke-width="${f(hair)}" opacity="0.45"/>`
      );
    }

    // Stepped radial perimeter telemetry bars (Braun / NASA flight dial feel!)
    const barCount = Math.max(18, Math.round(params.dataPoints * 3));
    const barStep = (Math.PI * 2) / barCount;
    const hOrder = Math.max(1, Math.round(params.harmonics ?? 4));
    const seedPhase = rng.range(0, Math.PI * 2);

    for (let b = 0; b < barCount; b++) {
      const a = b * barStep - Math.PI * 0.5;
      const mag =
        0.5 +
        0.32 * Math.cos(hOrder * a + sweepRad) +
        0.18 * Math.sin((hOrder + 2) * a - seedPhase);
      const rIn = r * 0.78;
      const rOut = rIn + r * 0.2 * clamp(mag, 0.08, 1);
      const isPeak = params.accentSweep && mag > 0.84;
      (isPeak ? accent : primary).push(
        `<line x1="${f(cx + Math.cos(a) * rIn)}" y1="${f(cy + Math.sin(a) * rIn)}" x2="${f(
          cx + Math.cos(a) * rOut
        )}" y2="${f(cy + Math.sin(a) * rOut)}" stroke="${
          isPeak ? colors.spot : colors.ink
        }" stroke-width="${f(Math.max(sw * 1.2, (r * 0.45) / barCount))}"/>`
      );
    }

    // Smooth mathematical harmonic polar curve (cardioid / super-rose + inner harmonic echo!)
    const curveSteps = 220;
    const outerCurve: Vec2[] = [];
    const innerCurve: Vec2[] = [];
    const aCoeff = 0.24 + rng.next() * 0.14;
    const bCoeff = 0.12 + rng.next() * 0.12;
    for (let i = 0; i < curveSteps; i++) {
      const theta = (i / curveSteps) * Math.PI * 2;
      const rNorm =
        0.48 +
        aCoeff * Math.cos(hOrder * theta + sweepRad) +
        bCoeff * Math.sin((hOrder + 1) * theta + seedPhase);
      const rad = r * 0.74 * clamp(rNorm, 0.12, 0.98);
      outerCurve.push({ x: cx + Math.cos(theta) * rad, y: cy + Math.sin(theta) * rad });
      innerCurve.push({
        x: cx + Math.cos(theta) * rad * 0.58,
        y: cy + Math.sin(theta) * rad * 0.58,
      });
    }

    primary.push(
      `<path d="${polylineToD(outerCurve, true)}" fill="${colors.ink}" fill-opacity="0.12" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.65)}" stroke-linejoin="round"/>`,
      `<path d="${polylineToD(innerCurve, true)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.85)}" stroke-dasharray="5 4"/>`
    );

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
        )} ${f(y1)}Z" fill="${colors.spot}" opacity="0.14"/>`,
        `<path d="${circleArcD(cx, cy, r, a0, a1)}" fill="none" stroke="${
          colors.spot
        }" stroke-width="${f(sw * 2.1)}"/>`,
        `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${
          colors.spot
        }" stroke-width="${f(sw * 1.35)}"/>`
      );
    }

    if (params.ticks) addDegreeRing();

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `HARMONIC POLAR H${hOrder} · ${rings}R`,
    };
  }

  if (params.mode === 'astrolabe') {
    // SWISS CHRONOMETER / CELESTIAL ASTROLABE DIAL!
    const dialClipId = `geo-astro-clip-${seed.replace(/[^a-z0-9]/gi, '')}`;
    defs.push(
      `<clipPath id="${dialClipId}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.94)}"/></clipPath>`
    );

    // Outer graduated double bezel
    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.85)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.94)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.0)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.62)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.85)}" stroke-dasharray="5 4"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.28)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.95)}"/>`
    );

    // Eccentric stereographic altitude almucantar circles clipped strictly inside the dial!
    const almucantars: string[] = [];
    const latOffset = clamp(params.offset, 0.08, 0.45);
    const poleX = cx + Math.cos(sweepRad - Math.PI * 0.5) * r * latOffset * 1.15;
    const poleY = cy + Math.sin(sweepRad - Math.PI * 0.5) * r * latOffset * 1.15;

    for (let i = 1; i <= rings; i++) {
      const u = i / rings;
      const acx = lerp(poleX, cx, u * 0.55);
      const acy = lerp(poleY, cy, u * 0.55);
      const ar = r * lerp(0.14, 1.12, u);
      almucantars.push(
        `<circle cx="${f(acx)}" cy="${f(acy)}" r="${f(ar)}" fill="none" stroke="${
          colors.muted
        }" stroke-width="${f(hair * 1.05)}" opacity="0.68"/>`
      );
    }

    // Stereographic azimuth arcs radiating from eccentric zenith pole
    const azCount = Math.max(6, Math.min(24, spokes));
    for (let s = 0; s < azCount; s++) {
      const a = sweepRad + (s / azCount) * Math.PI * 2;
      const arcCx = poleX + Math.cos(a) * r * 0.95;
      const arcCy = poleY + Math.sin(a) * r * 0.95;
      almucantars.push(
        `<circle cx="${f(arcCx)}" cy="${f(arcCy)}" r="${f(r * 0.95)}" fill="none" stroke="${
          colors.muted
        }" stroke-width="${f(hair * 0.85)}" opacity="0.4"/>`
      );
    }
    grid.push(`<g clip-path="url(#${dialClipId})">${almucantars.join('')}</g>`);

    // Eccentric Ecliptic ring (the signature astrolabe rete circle!)
    const ecR = r * 0.66;
    const ecX = cx - Math.cos(sweepRad - Math.PI * 0.5) * r * 0.24;
    const ecY = cy - Math.sin(sweepRad - Math.PI * 0.5) * r * 0.24;
    primary.push(
      `<circle cx="${f(ecX)}" cy="${f(ecY)}" r="${f(ecR)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.65)}"/>`,
      `<circle cx="${f(ecX)}" cy="${f(ecY)}" r="${f(ecR - sw * 4.5)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.85)}"/>`
    );

    // Ecliptic zodiac / degree divisions around the eccentric ring
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      primary.push(
        `<line x1="${f(ecX + Math.cos(a) * (ecR - sw * 4.5))}" y1="${f(
          ecY + Math.sin(a) * (ecR - sw * 4.5)
        )}" x2="${f(ecX + Math.cos(a) * ecR)}" y2="${f(
          ecY + Math.sin(a) * ecR
        )}" stroke="${colors.ink}" stroke-width="${f(i % 2 === 0 ? sw : hair)}"/>`
      );
    }

    // Deterministic star-pointer constellation nodes & alidade sighting rule
    const starCount = Math.max(3, Math.min(24, Math.round(params.dataPoints)));
    const stars: Vec2[] = [];
    for (let i = 0; i < starCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = r * (0.24 + rng.next() * 0.62);
      stars.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d });
    }
    primary.push(
      `<path d="${polylineToD(stars)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
        hair
      )}" stroke-dasharray="3 4" opacity="0.65"/>`
    );
    for (let i = 0; i < stars.length; i++) {
      const st = stars[i];
      const spotStar = params.accentSweep && i < 2;
      (spotStar ? accent : primary).push(
        `<circle cx="${f(st.x)}" cy="${f(st.y)}" r="${f(sw * 2.3)}" fill="${
          spotStar ? colors.spot : colors.ink
        }"/>`
      );
    }

    // Alidade sighting rule bisecting the astrolabe
    const ruleCol = params.accentSweep ? colors.spot : colors.ink;
    const rx1 = cx + Math.cos(sweepRad) * r * 1.04;
    const ry1 = cy + Math.sin(sweepRad) * r * 1.04;
    const rx2 = cx - Math.cos(sweepRad) * r * 1.04;
    const ry2 = cy - Math.sin(sweepRad) * r * 1.04;
    accent.push(
      `<line x1="${f(rx1)}" y1="${f(ry1)}" x2="${f(rx2)}" y2="${f(ry2)}" stroke="${ruleCol}" stroke-width="${f(
        sw * 1.6
      )}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(sw * 4)}" fill="none" stroke="${ruleCol}" stroke-width="${f(
        sw * 1.3
      )}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(sw * 1.8)}" fill="${ruleCol}"/>`
    );

    if (params.ticks) addDegreeRing();

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `ASTROLABE ${rings}A · ${starCount} STARS`,
    };
  }

  if (params.mode === 'fresnel') {
    // FRESNEL ZONE PLATE & MULTI-POLE OPTICAL INTERFERENCE MOIRÉ!
    const polesCount = Math.max(1, Math.min(6, Math.round(params.poles ?? 2)));
    const sep = Math.max(0.05, params.offset) * r * 0.92;
    const centers: Vec2[] = [];

    if (polesCount === 1) {
      centers.push({ x: cx, y: cy });
    } else {
      for (let p = 0; p < polesCount; p++) {
        const a = sweepRad + (p / polesCount) * Math.PI * 2;
        centers.push({ x: cx + Math.cos(a) * sep, y: cy + Math.sin(a) * sep });
      }
    }

    if (polesCount === 1) {
      // Authentic Fresnel Optical Zone Plate: r_k = R * sqrt(k / N) alternating solid ink & open bands!
      const zones = Math.max(6, rings);
      for (let k = 0; k < zones; k++) {
        if (k % 2 !== 0) continue;
        const rIn = r * Math.sqrt(k / zones);
        const rOut = r * Math.sqrt((k + 1) / zones);
        const isSpot = params.accentSweep && k === Math.floor(zones * 0.5) - (Math.floor(zones * 0.5) % 2);
        (isSpot ? accent : primary).push(
          `<path d="${annularRingD(cx, cy, rIn, rOut)}" fill="${
            isSpot ? colors.spot : colors.ink
          }" fill-rule="evenodd"/>`
        );
      }
      // Optional crisp optical cross-grating spokes slicing the zone plate
      if (spokes > 4) {
        const rayN = Math.min(24, spokes);
        for (let s = 0; s < rayN; s++) {
          const a = sweepRad + (s / rayN) * Math.PI * 2;
          reticle.push(
            `<line x1="${f(cx + Math.cos(a) * r * 0.16)}" y1="${f(
              cy + Math.sin(a) * r * 0.16
            )}" x2="${f(cx + Math.cos(a) * r * 1.03)}" y2="${f(
              cy + Math.sin(a) * r * 1.03
            )}" stroke="${colors.ink}" stroke-width="${f(hair * 0.9)}" opacity="0.55"/>`
          );
        }
      }
    } else {
      // Multi-pole (2, 3, or 4 poles) Fresnel/Moiré interference lenses!
      const maxR = r * (polesCount === 2 ? 0.86 : 0.78);
      for (const c of centers) {
        for (let i = 1; i <= rings; i++) {
          // Slight quadratic Fresnel acceleration gives insane optical beating!
          const u = i / rings;
          const ri = maxR * Math.pow(u, 0.82);
          primary.push(
            `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(ri)}" fill="none" stroke="${
              colors.ink
            }" stroke-width="${f(sw * lerp(1.35, 0.65, u))}"/>`
          );
        }
      }
      // Interference focal polygon & nodes
      const col = params.accentSweep ? colors.spot : colors.ink;
      accent.push(
        `<path d="${polylineToD(centers, centers.length > 2)}" fill="none" stroke="${col}" stroke-width="${f(
          sw * 1.35
        )}"/>`
      );
      for (const c of centers) {
        accent.push(`<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(sw * 2.8)}" fill="${col}"/>`);
      }
    }

    if (params.ticks) addDegreeRing();

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: polesCount === 1 ? `FRESNEL ${rings} ZONES` : `MOIRÉ ${polesCount}-POLE ×${rings}`,
    };
  }

  // OPTICAL RANGEFINDER & VERNIER SIGHTING RETICLE
  const tx = cx + Math.cos(sweepRad) * params.offset * r * 0.85;
  const ty = cy + Math.sin(sweepRad) * params.offset * r * 0.85;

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
          }" stroke-width="${f(sw * (i === rings - 1 ? 1.55 : 0.92))}"/>`
        );
      }
    } else {
      primary.push(
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(ri)}" fill="none" stroke="${
          colors.ink
        }" stroke-width="${f(i === rings ? sw * 1.45 : sw * 0.78)}"/>`
      );
    }
  }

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

  const vernierSteps = 10;
  for (let v = 1; v < vernierSteps; v++) {
    const d = (v / vernierSteps) * r * 0.92;
    const tLen = v % 2 === 0 ? 10 : 4.5;
    reticle.push(
      `<line x1="${f(cx + d)}" y1="${f(cy - tLen)}" x2="${f(cx + d)}" y2="${f(cy + tLen)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
      `<line x1="${f(cx - d)}" y1="${f(cy - tLen)}" x2="${f(cx - d)}" y2="${f(cy + tLen)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
      `<line x1="${f(cx - tLen)}" y1="${f(cy + d)}" x2="${f(cx + tLen)}" y2="${f(cy + d)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
      `<line x1="${f(cx - tLen)}" y1="${f(cy - d)}" x2="${f(cx + tLen)}" y2="${f(cy - d)}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`
    );
  }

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
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `RETICLE ${rings}R · ${spokes}AX`,
  };
}
