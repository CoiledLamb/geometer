import { PRNG } from 'brutalbench/prng';
import type { GeneratedLayers, TunnelParams } from '../../types';
import { clamp, DEG, f, GeneratorContext, lerp, polylineToD, quadToD, rotateXYZ, Vec2 } from '../math';

function sampleCrossSection(
  section: TunnelParams['section'],
  ribs: number,
  halfW: number,
  halfH: number
): Vec2[] {
  const pts: Vec2[] = [];
  if (section === 'rect') {
    const perSide = Math.max(1, Math.round(ribs / 4));
    const total = perSide * 4;
    for (let k = 0; k < total; k++) {
      const side = Math.floor(k / perSide);
      const u = (k % perSide) / perSide;
      if (side === 0) pts.push({ x: lerp(-halfW, halfW, u), y: -halfH });
      else if (side === 1) pts.push({ x: halfW, y: lerp(-halfH, halfH, u) });
      else if (side === 2) pts.push({ x: lerp(halfW, -halfW, u), y: halfH });
      else pts.push({ x: -halfW, y: lerp(halfH, -halfH, u) });
    }
    return pts;
  }

  if (section === 'arch') {
    // Brutalist concrete barrel-vault arch: semicircular ceiling + vertical side walls + flat floor
    const archSegs = Math.max(6, Math.round(ribs * 0.5));
    const wallSegs = Math.max(2, Math.round(ribs * 0.16));
    const floorSegs = Math.max(2, Math.round(ribs * 0.18));
    const archY = -halfH * 0.12;
    const rArch = halfW;
    // Semicircle left -> top -> right
    for (let i = 0; i <= archSegs; i++) {
      const a = Math.PI + (i / archSegs) * Math.PI;
      pts.push({ x: Math.cos(a) * rArch, y: archY + Math.sin(a) * halfH * 0.88 });
    }
    // Right wall down to floor
    for (let i = 1; i <= wallSegs; i++) {
      pts.push({ x: halfW, y: lerp(archY, halfH, i / wallSegs) });
    }
    // Flat floor right -> left
    for (let i = 1; i <= floorSegs; i++) {
      pts.push({ x: lerp(halfW, -halfW, i / floorSegs), y: halfH });
    }
    // Left wall up to arch springline
    for (let i = 1; i < wallSegs; i++) {
      pts.push({ x: -halfW, y: lerp(halfH, archY, i / wallSegs) });
    }
    return pts;
  }

  if (section === 'octagon') {
    const sides = 8;
    const perEdge = Math.max(1, Math.round(ribs / sides));
    const corners: Vec2[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
      corners.push({ x: Math.cos(a) * halfW * 1.06, y: Math.sin(a) * halfH * 1.06 });
    }
    for (let i = 0; i < sides; i++) {
      const c0 = corners[i];
      const c1 = corners[(i + 1) % sides];
      for (let j = 0; j < perEdge; j++) {
        const u = j / perEdge;
        pts.push({ x: lerp(c0.x, c1.x, u), y: lerp(c0.y, c1.y, u) });
      }
    }
    return pts;
  }

  if (section === 'diamond') {
    const perEdge = Math.max(1, Math.round(ribs / 4));
    const corners: Vec2[] = [
      { x: 0, y: -halfH * 1.12 },
      { x: halfW * 1.12, y: 0 },
      { x: 0, y: halfH * 1.12 },
      { x: -halfW * 1.12, y: 0 },
    ];
    for (let i = 0; i < 4; i++) {
      const c0 = corners[i];
      const c1 = corners[(i + 1) % 4];
      for (let j = 0; j < perEdge; j++) {
        const u = j / perEdge;
        pts.push({ x: lerp(c0.x, c1.x, u), y: lerp(c0.y, c1.y, u) });
      }
    }
    return pts;
  }

  // CIRCLE
  const n = Math.max(12, ribs);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * halfW, y: Math.sin(a) * halfH });
  }
  return pts;
}

export function generateTunnel(params: TunnelParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { width, height, cx, cy, innerW, innerH, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`tunnel:${seed}`);
  const rings = Math.max(3, Math.round(params.rings));
  const ribs = Math.max(4, Math.round(params.ribs));
  const vx = cx + params.vanishX * innerW;
  const vy = cy + params.vanishY * innerH;
  const curve = Math.max(0.25, params.depthCurve);
  const twistRad = params.twist * DEG;
  const bend = clamp(params.bend ?? 0, -1.2, 1.2);
  const section = params.section ?? 'rect';

  if (params.style === 'corridor' || params.style === 'wormhole') {
    const isWormhole = params.style === 'wormhole';
    const halfW = innerW * 0.49 * params.mouthScale;
    const halfH = innerH * 0.49 * params.mouthScale;
    const minScale = clamp(params.aperture, 0.03, 0.56);
    const baseSection = sampleCrossSection(section, ribs, halfW, halfH);
    const totalPts = baseSection.length;

    const ringGrid: Vec2[][] = [];
    for (let d = 0; d <= rings; d++) {
      const t = d / rings;
      const eased = Math.pow(t, curve);
      const s = lerp(1, minScale, eased);

      // Sweeping architectural bend or optical S-curve wormhole centerline!
      const bendAmpX = innerW * 0.32 * (isWormhole ? (Math.abs(bend) < 0.12 ? 0.55 : bend) : bend);
      const bendAmpY = innerH * 0.24 * (isWormhole ? (Math.abs(bend) < 0.12 ? 0.45 : bend) : bend * 0.5);
      const offX = isWormhole
        ? Math.sin(t * Math.PI * 1.85) * bendAmpX * (1 - t * 0.35)
        : Math.sin(t * Math.PI) * bendAmpX;
      const offY = isWormhole
        ? Math.sin(t * Math.PI * 1.25 - 0.5) * bendAmpY * (1 - t * 0.3)
        : Math.sin(t * Math.PI) * bendAmpY;

      const rcx = lerp(cx, vx, eased) + offX;
      const rcy = lerp(cy, vy, eased) + offY;
      const ang = twistRad * eased;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      const row: Vec2[] = [];
      for (let k = 0; k < totalPts; k++) {
        const bp = baseSection[k];
        const rx = bp.x * ca - bp.y * sa;
        const ry = bp.x * sa + bp.y * ca;
        row.push({ x: rcx + rx * s, y: rcy + ry * s });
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

    if (params.solidCore) {
      primary.push(
        `<path d="${polylineToD(ringGrid[rings], true)}" fill="${colors.ink}" stroke="none"/>`
      );
    }

    // Longitudinal tunnel ribs
    const majorStride = Math.max(1, Math.round(totalPts / 8));
    for (let k = 0; k < totalPts; k++) {
      const pts: Vec2[] = [];
      for (let d = 0; d <= rings; d++) pts.push(ringGrid[d][k]);
      const isMajor = k % majorStride === 0;
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          isMajor ? sw * 1.3 : sw * 0.72
        )}" stroke-linejoin="round"/>`
      );
    }

    // Receding structural concrete ribs with alternating heavy/hairline rhythm
    for (let d = 0; d <= rings; d++) {
      const isInner = d === rings;
      const isHeavyRib = d % 3 === 0;
      const taper = lerp(1.85, 0.48, d / rings) * (isHeavyRib ? 1.25 : 0.78);
      const el = `<path d="${polylineToD(ringGrid[d], true)}" fill="none" stroke="${
        isInner && params.accentCore ? colors.spot : colors.ink
      }" stroke-width="${f(isInner ? sw * 1.65 : sw * taper)}" stroke-linejoin="round"/>`;
      if (isInner && params.accentCore) accent.push(el);
      else primary.push(el);
    }

    if (params.accentCore) {
      const last = ringGrid[rings];
      const q1 = Math.floor(totalPts * 0.25);
      const q2 = Math.floor(totalPts * 0.5);
      const q3 = Math.floor(totalPts * 0.75);
      accent.push(
        `<line x1="${f(last[0].x)}" y1="${f(last[0].y)}" x2="${f(last[q2].x)}" y2="${f(
          last[q2].y
        )}" stroke="${colors.spot}" stroke-width="${f(sw * 0.85)}" opacity="0.9"/>`,
        `<line x1="${f(last[q1].x)}" y1="${f(last[q1].y)}" x2="${f(last[q3].x)}" y2="${f(
          last[q3].y
        )}" stroke="${colors.spot}" stroke-width="${f(sw * 0.85)}" opacity="0.9"/>`
      );
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `${isWormhole ? 'WORMHOLE' : 'VAULT'} ${section.toUpperCase()} ${rings}×${totalPts}`,
    };
  }

  if (params.style === 'funnel') {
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
      const shiftX = Math.sin(t * Math.PI) * bend * 0.48;
      const angOff = twistRad * Math.pow(t, 1.25) + phaseJitter;

      const row: { p: Vec2; z: number }[] = [];
      for (let k = 0; k < ribs; k++) {
        const a = (k / ribs) * Math.PI * 2 + angOff;
        row.push(project3D(Math.cos(a) * rad + shiftX, dropY, Math.sin(a) * rad));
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

    if (params.solidCore) {
      const throat2d = ringPts[rings].map((pt) => pt.p);
      primary.push(
        `<path d="${polylineToD(throat2d, true)}" fill="${colors.ink}" stroke="none"/>`
      );
    }

    for (let k = 0; k < ribs; k++) {
      const pts = ringPts.map((row) => row[k].p);
      primary.push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.85
        )}" stroke-linejoin="round"/>`
      );
    }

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
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `GRAVITY WELL ${rings}×${ribs}`,
    };
  }

  // MONOLITH PLANE: Converging Perspective Architectural Ground + Receding Brutalist Slabs/Portals!
  const halfW = innerW * 0.52 * params.mouthScale;
  const botEdge = cy + innerH * 0.48;
  const hy = clamp(vy, cy - innerH * 0.3, cy + innerH * 0.25);
  const cols = Math.max(4, ribs);

  const floorRows: Vec2[][] = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const y = lerp(botEdge, hy + 8, Math.pow(t, 1 / Math.max(0.35, curve)));
    const depth = Math.abs(y - hy) / Math.max(1, Math.abs(botEdge - hy));
    const row: Vec2[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const x = vx + u * halfW * (0.24 + depth * 1.48);
      row.push({ x, y });
    }
    floorRows.push(row);
  }

  if (params.checkerFill) {
    for (let r = 0; r < rings; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2 !== 0) continue;
        grid.push(
          `<path d="${quadToD(
            floorRows[r][c],
            floorRows[r][c + 1],
            floorRows[r + 1][c + 1],
            floorRows[r + 1][c]
          )}" fill="${colors.ink}" stroke="none"/>`
        );
      }
    }
  }

  for (let r = 0; r <= rings; r++) {
    grid.push(
      `<path d="${polylineToD(floorRows[r])}" fill="none" stroke="${colors.ink}" stroke-width="${f(
        sw * lerp(1.35, 0.42, r / rings)
      )}"/>`
    );
  }
  for (let c = 0; c <= cols; c++) {
    const pts = floorRows.map((row) => row[c]);
    grid.push(
      `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
        sw * 0.78
      )}"/>`
    );
  }

  // Horizon line & sun/eclipse beacon
  const sunR = Math.max(22, radius * 0.24);
  if (params.solidCore) {
    grid.push(
      `<circle cx="${f(vx)}" cy="${f(hy - sunR * 0.35)}" r="${f(sunR * 0.72)}" fill="${colors.ink}"/>`
    );
  }
  const hLine = `<line x1="${f(cx - innerW * 0.5)}" y1="${f(hy)}" x2="${f(
    cx + innerW * 0.5
  )}" y2="${f(hy)}" stroke="${params.accentCore ? colors.spot : colors.ink}" stroke-width="${f(
    sw * 1.35
  )}"/>`;
  if (params.accentCore) {
    accent.push(
      hLine,
      `<circle cx="${f(vx)}" cy="${f(hy - sunR * 0.35)}" r="${f(sunR)}" fill="none" stroke="${
        colors.spot
      }" stroke-width="${f(sw * 1.4)}"/>`
    );
  } else {
    grid.push(hLine);
  }

  // Receding 3D Perspective Brutalist Monolith Slabs & Portal Frames standing on the plane!
  const monolithPairs = Math.max(3, Math.min(8, Math.round(rings * 0.42)));
  const slabSilhouettes: string[] = [];
  const slabDrawOps: string[] = [];

  for (let m = monolithPairs; m >= 1; m--) {
    const t = m / (monolithPairs + 0.8); // far -> near
    const depth = Math.pow(1 - t, curve * 0.85); // small far, big near
    const baseY = lerp(hy + 12, botEdge - 14, depth);
    const slabH = innerH * (0.28 + rng.next() * 0.24) * (0.22 + depth * 0.92);
    const slabW = innerW * (0.048 + params.aperture * 0.14) * (0.22 + depth * 0.92);
    const laneOffset = innerW * (0.14 + (m % 2) * 0.11 + Math.abs(bend) * 0.08) * (0.22 + depth * 1.15);
    const sideW = slabW * 0.42;
    const sideShiftY = slabH * 0.04;

    for (const sign of [-1, 1] as const) {
      const fx = vx + sign * laneOffset - slabW * 0.5;
      const fy = baseY - slabH;
      const frontQuad = quadToD(
        { x: fx, y: fy },
        { x: fx + slabW, y: fy },
        { x: fx + slabW, y: baseY },
        { x: fx, y: baseY }
      );
      const innerX = sign > 0 ? fx : fx + slabW;
      const sideOuterX = innerX - sign * sideW;
      const sideQuad = quadToD(
        { x: innerX, y: fy },
        { x: sideOuterX, y: fy + sideShiftY },
        { x: sideOuterX, y: baseY - sideShiftY * 1.4 },
        { x: innerX, y: baseY }
      );

      const isAccentSlab = params.accentCore && m === 2 && sign === 1;
      const frontFill = isAccentSlab
        ? colors.spot
        : colors.paper !== null
        ? colors.paper
        : 'none';
      const sideFill = colors.ink;
      const sil = `${frontQuad} ${sideQuad}`;
      slabSilhouettes.push(sil);
      slabDrawOps.push(
        `<path d="${sideQuad}" fill="${sideFill}" stroke="${colors.ink}" stroke-width="${f(
          sw * 0.9
        )}" stroke-linejoin="round"/><path d="${frontQuad}" fill="${frontFill}" stroke="${
          colors.ink
        }" stroke-width="${f(sw * lerp(0.75, 1.45, depth))}" stroke-linejoin="round"/>`
      );
    }
  }

  if (colors.paper !== null) {
    primary.push(...slabDrawOps);
  } else {
    // True alpha ground occlusion for monolith slabs!
    for (let i = 0; i < slabDrawOps.length; i++) {
      if (i < slabDrawOps.length - 1) {
        const maskId = `${ctx.idp}-mono-occ-${i}`;
        const nearer = slabSilhouettes.slice(i + 1).join(' ');
        defs.push(
          `<mask id="${maskId}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${width}" height="${height}" fill="white"/><path d="${nearer}" fill="black"/></mask>`
        );
        primary.push(`<g mask="url(#${maskId})">${slabDrawOps[i]}</g>`);
      } else {
        primary.push(`<g>${slabDrawOps[i]}</g>`);
      }
    }
  }

  return {
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `MONOLITH PLANE ${monolithPairs * 2} SLABS`,
  };
}
