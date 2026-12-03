import { PRNG } from 'mimeographist/core';
import type { GeneratedLayers, GlobeParams } from '../../types';
import { DEG, f, GeneratorContext, polylineToD, rotateXYZ, Vec2, Vec3 } from '../math';

function splitByVisibility(
  pts: Vec3[],
  cx: number,
  cy: number,
  radius: number,
  closed: boolean
): { front: Vec2[][]; back: Vec2[][] } {
  const front: Vec2[][] = [];
  const back: Vec2[][] = [];
  const total = closed ? pts.length : pts.length - 1;
  let curFront: Vec2[] = [];
  let curBack: Vec2[] = [];

  const pushSeg = (target: Vec2[][], cur: Vec2[]) => {
    if (cur.length >= 2) target.push(cur);
  };

  for (let i = 0; i < total; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const za = a.z;
    const zb = b.z;
    const pa: Vec2 = { x: cx + a.x * radius, y: cy + a.y * radius };
    const pb: Vec2 = { x: cx + b.x * radius, y: cy + b.y * radius };

    if (za >= 0 && zb >= 0) {
      if (curBack.length >= 2) {
        pushSeg(back, curBack);
        curBack = [];
      }
      if (curFront.length === 0) curFront.push(pa);
      curFront.push(pb);
    } else if (za < 0 && zb < 0) {
      if (curFront.length >= 2) {
        pushSeg(front, curFront);
        curFront = [];
      }
      if (curBack.length === 0) curBack.push(pa);
      curBack.push(pb);
    } else {
      const t = za / (za - zb);
      const xm = cx + (a.x + (b.x - a.x) * t) * radius;
      const ym = cy + (a.y + (b.y - a.y) * t) * radius;
      const pm: Vec2 = { x: xm, y: ym };
      if (za >= 0) {
        if (curFront.length === 0) curFront.push(pa);
        curFront.push(pm);
        pushSeg(front, curFront);
        curFront = [];
        curBack = [pm, pb];
      } else {
        if (curBack.length === 0) curBack.push(pa);
        curBack.push(pm);
        pushSeg(back, curBack);
        curBack = [];
        curFront = [pm, pb];
      }
    }
  }
  pushSeg(front, curFront);
  pushSeg(back, curBack);
  return { front, back };
}

function addReticleOverlay(
  reticle: string[],
  cx: number,
  cy: number,
  r: number,
  sw: number,
  ink: string,
  spot: string,
  accent: boolean
): void {
  const outer = r * 1.16;
  const tickIn = r * 1.09;
  const tickOut = r * 1.15;
  const hair = Math.max(0.65, sw * 0.65);

  // Subtle calibrated tick ring
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const major = i % 9 === 0;
    const r0 = major ? r * 1.06 : tickIn;
    const r1 = major ? outer + 6 : tickOut;
    reticle.push(
      `<line x1="${f(cx + Math.cos(a) * r0)}" y1="${f(cy + Math.sin(a) * r0)}" x2="${f(
        cx + Math.cos(a) * r1
      )}" y2="${f(cy + Math.sin(a) * r1)}" stroke="${major && accent ? spot : ink}" stroke-width="${f(
        major ? sw * 0.9 : hair
      )}"/>`
    );
  }

  // Cardinal crosshair arms outside limb
  const gap = r * 1.03;
  const reach = r * 1.24;
  reticle.push(
    `<path d="M${f(cx - reach)} ${f(cy)}H${f(cx - gap)}M${f(cx + gap)} ${f(cy)}H${f(
      cx + reach
    )}M${f(cx)} ${f(cy - reach)}V${f(cy - gap)}M${f(cx)} ${f(cy + gap)}V${f(
      cy + reach
    )}" fill="none" stroke="${ink}" stroke-width="${f(hair)}"/>`
  );

  // Center sighting crosshair
  const cArm = Math.max(8, r * 0.055);
  reticle.push(
    `<path d="M${f(cx - cArm)} ${f(cy)}H${f(cx + cArm)}M${f(cx)} ${f(cy - cArm)}V${f(
      cy + cArm
    )}" fill="none" stroke="${accent ? spot : ink}" stroke-width="${f(hair * 1.15)}"/>`
  );
}

export function generateGlobe(params: GlobeParams, ctx: GeneratorContext): GeneratedLayers {
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];
  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`globe:${seed}`);

  const rx = params.tiltX * DEG;
  const ry = (params.tiltY + rng.range(-6, 6)) * DEG;
  const rz = params.tiltZ * DEG;
  const meridians = Math.max(2, Math.round(params.meridians));
  const parallels = Math.max(2, Math.round(params.parallels));
  const hairSw = Math.max(0.6, sw * 0.65);

  if (params.projection === 'interrupted') {
    const lobes = Math.max(2, Math.round(params.lobes));
    const mapW = ctx.innerW * 0.92;
    const mapH = Math.min(ctx.innerH * 0.72, mapW * 0.56);
    const halfH = mapH * 0.5;
    const lobeW = mapW / lobes;
    const x0 = cx - mapW * 0.5;
    const mPerLobe = Math.max(2, Math.round(meridians / lobes));

    // Horizontal parallels across each lobe
    for (let p = 1; p < parallels; p++) {
      const lat = ((p / parallels) - 0.5) * Math.PI;
      const py = cy + (lat / (Math.PI * 0.5)) * halfH;
      const cosLat = Math.cos(lat);
      const isEq = Math.abs(lat) < 0.08;
      for (let l = 0; l < lobes; l++) {
        const lcx = x0 + (l + 0.5) * lobeW;
        const hw = (lobeW * 0.5) * cosLat;
        const line = `<line x1="${f(lcx - hw)}" y1="${f(py)}" x2="${f(lcx + hw)}" y2="${f(
          py
        )}" stroke="${isEq && params.accentEquator ? colors.spot : colors.ink}" stroke-width="${f(
          isEq ? sw * 1.35 : sw * 0.85
        )}"/>`;
        if (isEq && params.accentEquator) accent.push(line);
        else primary.push(line);
      }
    }

    // Equator spine
    const eqLine = `<line x1="${f(x0 - 18)}" y1="${f(cy)}" x2="${f(x0 + mapW + 18)}" y2="${f(
      cy
    )}" stroke="${params.accentEquator ? colors.spot : colors.ink}" stroke-width="${f(sw * 1.25)}"/>`;
    if (params.accentEquator) accent.push(eqLine);
    else primary.push(eqLine);

    // Sinusoidal lobe outlines & interior meridians
    const steps = 48;
    for (let l = 0; l < lobes; l++) {
      const lcx = x0 + (l + 0.5) * lobeW;
      for (let m = 0; m <= mPerLobe; m++) {
        const frac = (m / mPerLobe) * 2 - 1; // -1..1
        const isEdge = m === 0 || m === mPerLobe;
        const pts: Vec2[] = [];
        for (let s = 0; s <= steps; s++) {
          const lat = ((s / steps) - 0.5) * Math.PI;
          const x = lcx + frac * (lobeW * 0.5) * Math.cos(lat);
          const y = cy + (lat / (Math.PI * 0.5)) * halfH;
          pts.push({ x, y });
        }
        primary.push(
          `<path d="${polylineToD(pts)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
            isEdge ? sw * 1.25 : sw * 0.78
          )}"/>`
        );
      }
    }

    if (params.reticle) {
      // Polar tick bars above and below interrupted lobes
      for (let l = 0; l < lobes; l++) {
        const lcx = x0 + (l + 0.5) * lobeW;
        reticle.push(
          `<line x1="${f(lcx)}" y1="${f(cy - halfH - 18)}" x2="${f(lcx)}" y2="${f(
            cy - halfH - 4
          )}" stroke="${params.accentEquator ? colors.spot : colors.ink}" stroke-width="${f(hairSw)}"/>`,
          `<line x1="${f(lcx)}" y1="${f(cy + halfH + 4)}" x2="${f(lcx)}" y2="${f(
            cy + halfH + 18
          )}" stroke="${params.accentEquator ? colors.spot : colors.ink}" stroke-width="${f(hairSw)}"/>`
        );
      }
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `INTERRUPTED ${lobes}-LOBE`,
    };
  }

  if (params.projection === 'azimuthal') {
    const r = radius * 0.86;
    // Concentric latitude circles
    for (let p = 1; p <= parallels; p++) {
      const rp = (p / parallels) * r;
      const isTropic = p === Math.round(parallels * 0.5);
      const el = `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rp)}" fill="none" stroke="${
        isTropic && params.accentEquator ? colors.spot : colors.ink
      }" stroke-width="${f(p === parallels ? sw * 1.35 : isTropic ? sw * 1.15 : sw * 0.82)}"/>`;
      if (isTropic && params.accentEquator) accent.push(el);
      else primary.push(el);
    }

    // Radial meridians
    const rotRad = params.tiltY * DEG;
    for (let m = 0; m < meridians; m++) {
      const a = rotRad + (m / meridians) * Math.PI * 2;
      const innerR = m % 2 === 0 ? 0 : r / parallels;
      primary.push(
        `<line x1="${f(cx + Math.cos(a) * innerR)}" y1="${f(cy + Math.sin(a) * innerR)}" x2="${f(
          cx + Math.cos(a) * r
        )}" y2="${f(cy + Math.sin(a) * r)}" stroke="${colors.ink}" stroke-width="${f(
          m % 4 === 0 ? sw : sw * 0.72
        )}"/>`
      );
    }

    // Tilted great-circle overlays for orbital / celestial drama
    const orbitCount = Math.max(0, Math.round(params.orbitRings));
    for (let o = 0; o < orbitCount; o++) {
      const phase = rotRad + (o / Math.max(1, orbitCount)) * Math.PI;
      const rxO = r * (0.68 + o * 0.14);
      const ryO = r * (0.28 + Math.abs(Math.sin(params.orbitTilt * DEG)) * 0.42);
      const deg = (phase / DEG) + params.tiltZ;
      accent.push(
        `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rxO)}" ry="${f(
          ryO
        )}" transform="rotate(${f(deg)} ${f(cx)} ${f(cy)})" fill="none" stroke="${
          params.accentEquator ? colors.spot : colors.ink
        }" stroke-width="${f(sw * 1.05)}" stroke-dasharray="${o % 2 === 1 ? '6 4' : ''}"/>`
      );
    }

    if (params.reticle) {
      addReticleOverlay(reticle, cx, cy, r, sw, colors.ink, colors.spot, params.accentEquator);
    }

    return {
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `AZIMUTHAL ${meridians}×${parallels}`,
    };
  }

  // ORTHOGRAPHIC SPHERE & ARMILLARY SPHERE
  const isArmillary = params.projection === 'armillary';
  const r = radius * (isArmillary ? 0.76 : 0.84);
  const segs = 72;

  const drawCurve3D = (
    pts: Vec3[],
    closed: boolean,
    color: string,
    width: number,
    isAccent = false
  ) => {
    const { front, back } = splitByVisibility(pts, cx, cy, r, closed);
    const targetFront = isAccent ? accent : primary;
    for (const seg of front) {
      targetFront.push(
        `<path d="${polylineToD(seg)}" fill="none" stroke="${color}" stroke-width="${f(
          width
        )}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    }
    if (params.backface !== 'hidden') {
      const dash = params.backface === 'dashed' ? ` stroke-dasharray="${f(sw * 2.5)} ${f(sw * 2.5)}"` : '';
      const op = params.backface === 'dashed' ? '0.45' : '0.68';
      for (const seg of back) {
        grid.push(
          `<path d="${polylineToD(seg)}" fill="none" stroke="${
            isAccent ? colors.spot : colors.muted
          }" stroke-width="${f(width * 0.78)}" opacity="${op}"${dash}/>`
        );
      }
    }
  };

  // Parallels (always include true equator when parallels is odd so spot equator always renders)
  let drewEquator = false;
  for (let p = 1; p < parallels; p++) {
    const lat = ((p / parallels) - 0.5) * Math.PI;
    const isEq = Math.abs(lat) < 0.04;
    if (isEq) drewEquator = true;
    const cosL = Math.cos(lat);
    const sinL = Math.sin(lat);
    const pts: Vec3[] = [];
    for (let s = 0; s < segs; s++) {
      const lon = (s / segs) * Math.PI * 2;
      pts.push(
        rotateXYZ(
          { x: cosL * Math.cos(lon), y: sinL, z: cosL * Math.sin(lon) },
          rx,
          ry,
          rz
        )
      );
    }
    const useAccent = isEq && params.accentEquator;
    drawCurve3D(pts, true, useAccent ? colors.spot : colors.ink, isEq ? sw * 1.45 : sw * 0.85, useAccent);
  }
  if (!drewEquator && params.accentEquator) {
    const eqPts: Vec3[] = [];
    for (let s = 0; s < segs; s++) {
      const lon = (s / segs) * Math.PI * 2;
      eqPts.push(rotateXYZ({ x: Math.cos(lon), y: 0, z: Math.sin(lon) }, rx, ry, rz));
    }
    drawCurve3D(eqPts, true, colors.spot, sw * 1.45, true);
  }

  // Meridians
  for (let m = 0; m < meridians; m++) {
    const lon = (m / meridians) * Math.PI;
    const isPrime = m === 0;
    const pts: Vec3[] = [];
    for (let s = 0; s < segs; s++) {
      const lat = (s / segs) * Math.PI * 2;
      pts.push(
        rotateXYZ(
          {
            x: Math.cos(lat) * Math.cos(lon),
            y: Math.sin(lat),
            z: Math.cos(lat) * Math.sin(lon),
          },
          rx,
          ry,
          rz
        )
      );
    }
    const useAccent = isPrime && params.accentEquator && isArmillary;
    drawCurve3D(pts, true, useAccent ? colors.spot : colors.ink, isPrime ? sw * 1.15 : sw * 0.85, useAccent);
  }

  // Outer silhouette limb
  primary.push(
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="none" stroke="${colors.ink}" stroke-width="${f(
      sw * 1.45
    )}"/>`
  );

  // Polar axis rod for Armillary or tilted sphere
  if (isArmillary) {
    const pNorth = rotateXYZ({ x: 0, y: -1.26, z: 0 }, rx, ry, rz);
    const pSouth = rotateXYZ({ x: 0, y: 1.26, z: 0 }, rx, ry, rz);
    accent.push(
      `<line x1="${f(cx + pNorth.x * r)}" y1="${f(cy + pNorth.y * r)}" x2="${f(
        cx + pSouth.x * r
      )}" y2="${f(cy + pSouth.y * r)}" stroke="${
        params.accentEquator ? colors.spot : colors.ink
      }" stroke-width="${f(sw * 1.3)}"/>`,
      `<circle cx="${f(cx + pNorth.x * r)}" cy="${f(cy + pNorth.y * r)}" r="${f(
        sw * 2.4
      )}" fill="${params.accentEquator ? colors.spot : colors.ink}"/>`,
      `<circle cx="${f(cx + pSouth.x * r)}" cy="${f(cy + pSouth.y * r)}" r="${f(
        sw * 2.4
      )}" fill="none" stroke="${params.accentEquator ? colors.spot : colors.ink}" stroke-width="${f(
        sw * 1.1
      )}"/>`
    );
    // Outer graduated armillary bezel ring
    primary.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 1.13)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.3)}"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 1.19)}" fill="none" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 0.7)}"/>`
    );
  }

  // Orbital rings (true 3D front/back pass!)
  const orbitCount = Math.max(0, Math.round(params.orbitRings));
  for (let o = 0; o < orbitCount; o++) {
    const oRadius = 1.18 + o * 0.14;
    const oTiltX = (params.orbitTilt + o * 24) * DEG;
    const oTiltZ = (params.tiltZ - 18 + o * 31) * DEG;
    const pts: Vec3[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const p = rotateXYZ(
        { x: Math.cos(a) * oRadius, y: 0, z: Math.sin(a) * oRadius },
        oTiltX,
        ry * 0.5,
        oTiltZ
      );
      pts.push(p);
    }
    const { front, back } = splitByVisibility(pts, cx, cy, r, true);
    const ringCol = params.accentEquator && o === 0 ? colors.spot : colors.ink;
    for (const seg of back) {
      grid.push(
        `<path d="${polylineToD(seg)}" fill="none" stroke="${ringCol}" stroke-width="${f(
          sw * 0.9
        )}" opacity="0.45" stroke-dasharray="${f(sw * 2.2)} ${f(sw * 2)}"/>`
      );
    }
    for (const seg of front) {
      (o === 0 && params.accentEquator ? accent : primary).push(
        `<path d="${polylineToD(seg)}" fill="none" stroke="${ringCol}" stroke-width="${f(
          sw * 1.25
        )}"/>`
      );
    }
    // Orbiting satellite pip
    const satA = rng.range(0, Math.PI * 2);
    const sat = rotateXYZ(
      { x: Math.cos(satA) * oRadius, y: 0, z: Math.sin(satA) * oRadius },
      oTiltX,
      ry * 0.5,
      oTiltZ
    );
    if (sat.z >= -0.15) {
      accent.push(
        `<circle cx="${f(cx + sat.x * r)}" cy="${f(cy + sat.y * r)}" r="${f(
          sw * 2.3
        )}" fill="${ringCol}"/>`
      );
    }
  }

  if (params.reticle) {
    addReticleOverlay(
      reticle,
      cx,
      cy,
      isArmillary ? r * 1.19 : r,
      sw,
      colors.ink,
      colors.spot,
      params.accentEquator
    );
  }

  return {
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `${params.projection.toUpperCase()} ${meridians}×${parallels}`,
  };
}
