import { PRNG } from 'brutalbench/prng';
import { mixHex } from 'brutalbench/ramp';
import type { GeneratedLayers, TrailParams } from '../../types';
import { clamp, DEG, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

function buildSlicePath(
  shape: TrailParams['shape'],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad: number
): string {
  const ca = Math.cos(rotRad);
  const sa = Math.sin(rotRad);
  const xform = (lx: number, ly: number): Vec2 => ({
    x: cx + lx * ca - ly * sa,
    y: cy + lx * sa + ly * ca,
  });

  const pts: Vec2[] = [];
  if (shape === 'circle') {
    const segs = 96;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(xform(Math.cos(a) * rx, Math.sin(a) * ry));
    }
  } else if (shape === 'square') {
    pts.push(xform(-rx, -ry), xform(rx, -ry), xform(rx, ry), xform(-rx, ry));
  } else if (shape === 'triangle') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI * 0.5;
      pts.push(xform(Math.cos(a) * rx * 1.12, Math.sin(a) * ry * 1.12));
    }
  } else if (shape === 'star') {
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI * 0.5;
      const rr = i % 2 === 0 ? 1.08 : 0.44;
      pts.push(xform(Math.cos(a) * rx * rr, Math.sin(a) * ry * rr));
    }
  } else if (shape === 'pill') {
    const capR = Math.min(rx, ry) * 0.85;
    const flat = Math.max(0, rx - capR);
    const segs = 32;
    for (let i = 0; i <= segs; i++) {
      const a = -Math.PI * 0.5 + (i / segs) * Math.PI;
      pts.push(xform(flat + Math.cos(a) * capR, Math.sin(a) * capR));
    }
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.5 + (i / segs) * Math.PI;
      pts.push(xform(-flat + Math.cos(a) * capR, Math.sin(a) * capR));
    }
  } else {
    // Superellipse (squircle — classic brutalist TV-tube / Swiss emblem curve!)
    const segs = 96;
    const n = 3.2;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const lx = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * rx;
      const ly = Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * ry;
      pts.push(xform(lx, ly));
    }
  }
  return polylineToD(pts, true);
}

export function generateTrail(params: TrailParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { width, height, cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  // The front slice caps the extrusion. Over a zebra stack a spot-filled cap reads as one
  // more face; over plain paper slices a big spot disc swamps the stack, so it becomes a
  // solid ink face with a spot rim instead.
  const leadStyle = () =>
    params.style === 'alternating'
      ? { fill: colors.spot, stroke: colors.ink, width: sw * 1.6 }
      : { fill: colors.ink, stroke: colors.spot, width: sw * 2.2 };
  const rng = new PRNG(`trail:${seed}`);
  const count = Math.max(3, Math.round(params.slices));
  const spread = clamp(params.spread, 0.08, 1.25);
  const taper = clamp(params.taper, -0.9, 0.9);
  const twistRad = params.twist * DEG;
  const ar = clamp(params.aspectRatio, 0.2, 2.2);
  const baseR = radius * (params.spine === 'fan' ? 0.52 : 0.34);
  const pathSpan = radius * 0.66 * spread;
  const seedTilt = rng.range(-0.18, 0.18);

  interface SliceItem {
    d: string;
    center: Vec2;
    idx: number;
  }

  const slices: SliceItem[] = [];
  const spinePts: Vec2[] = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const u = t * 2 - 1; // -1..1
    let px = cx;
    let py = cy;
    let rot = twistRad * t + seedTilt;

    if (params.spine === 's-curve') {
      px = cx + Math.sin(u * Math.PI * 0.85) * pathSpan * 0.62;
      py = cy + u * pathSpan * 0.92;
      rot += Math.cos(u * Math.PI * 0.85) * 0.35;
    } else if (params.spine === 'arc') {
      const a = lerp(-Math.PI * 0.78, Math.PI * 0.58, t);
      px = cx + Math.cos(a) * pathSpan * 0.82;
      py = cy + Math.sin(a) * pathSpan * 0.82;
      rot += a + Math.PI * 0.5;
    } else if (params.spine === 'spiral') {
      const a = lerp(-Math.PI * 0.4, Math.PI * 2.15, t);
      const rSp = lerp(pathSpan * 0.92, pathSpan * 0.08, Math.pow(t, 0.85));
      px = cx + Math.cos(a) * rSp;
      py = cy + Math.sin(a) * rSp * 0.88 + pathSpan * 0.08;
      rot += a * 0.65;
    } else if (params.spine === 'loop') {
      const a = (i / count) * Math.PI * 2 - Math.PI * 0.5;
      px = cx + Math.cos(a) * pathSpan * 0.78;
      py = cy + Math.sin(a) * pathSpan * 0.78;
      rot = a + twistRad * (i / count);
    } else {
      // FAN — central-pivot twisted sculptural card fan (004, 036, 043, 070, 071)
      px = cx + Math.sin(u * Math.PI * 0.5) * pathSpan * 0.16;
      py = cy + u * pathSpan * 0.28;
      rot = lerp(-twistRad * 0.5, twistRad * 0.5, t) + seedTilt;
    }

    const scaleFactor =
      taper >= 0 ? lerp(1, Math.max(0.14, 1 - taper), t) : lerp(Math.max(0.14, 1 + taper), 1, t);
    const rx = baseR * scaleFactor * Math.sqrt(ar);
    const ry = baseR * scaleFactor / Math.sqrt(ar);
    const d = buildSlicePath(params.shape, px, py, rx, ry, rot);
    slices.push({ d, center: { x: px, y: py }, idx: i });
    spinePts.push({ x: px, y: py });
  }

  // Spine construction guide hairline
  // (the fan's spine is a short stub at the pivot, so it gets no guide)
  if (params.accentLead && params.spine !== 'fan' && spinePts.length >= 2) {
    grid.push(
      `<path d="${polylineToD(spinePts, params.spine === 'loop')}" fill="none" stroke="${
        colors.spot
      }" stroke-width="${f(sw * 0.8)}" stroke-dasharray="5 4" opacity="0.72"/>`
    );
  }

  if (params.style === 'wire') {
    for (let i = 0; i < slices.length; i++) {
      const isLead = i === slices.length - 1 && params.accentLead;
      const el = `<path d="${slices[i].d}" fill="none" stroke="${
        isLead ? colors.spot : colors.ink
      }" stroke-width="${f(isLead ? sw * 1.8 : sw * 1.2)}"/>`;
      if (isLead) accent.push(el);
      else primary.push(el);
    }
  } else if (colors.paper !== null) {
    // Opaque paper ground: crisp back-to-front painter's slices!
    const paperBack = colors.paper;
    for (let i = 0; i < slices.length; i++) {
      const isLead = i === slices.length - 1 && params.accentLead;
      const altInk = params.style === 'alternating' && i % 2 === 0;
      const lead = leadStyle();
      // plain stacks shade from paper toward the muted ink as they come forward, so the
      // extrusion reads as depth instead of a pile of outlines
      const shade = params.style === 'stacked' ? mixHex(paperBack, colors.muted, 0.7 * (i / Math.max(1, slices.length - 1))) : paperBack;
      const fill = isLead ? lead.fill : altInk ? colors.ink : shade;
      const stroke = isLead ? lead.stroke : altInk ? paperBack : colors.ink;
      const lw = isLead ? lead.width : sw * 1.6;
      const el = `<path d="${slices[i].d}" fill="${fill}" stroke="${stroke}" stroke-width="${f(
        lw
      )}" stroke-linejoin="round"/>`;
      if (isLead) accent.push(el);
      else primary.push(el);
    }
  } else {
    // Transparent alpha ground: exact per-slice cumulative SVG <mask> knockouts up to 64 slices!
    const maxMasks = Math.min(64, slices.length);
    const bands: SliceItem[][] = Array.from({ length: maxMasks }, () => []);
    for (let i = 0; i < slices.length; i++) {
      const b = Math.min(maxMasks - 1, Math.floor((i / slices.length) * maxMasks));
      bands[b].push(slices[i]);
    }
    const bandSilhouettes = bands.map((b) => b.map((s) => s.d).join(' '));

    for (let b = 0; b < maxMasks; b++) {
      const band = bands[b];
      if (!band.length) continue;
      const pathsSvg = band
        .map((s) => {
          const isLead = s.idx === slices.length - 1 && params.accentLead;
          const altInk = params.style === 'alternating' && s.idx % 2 === 0;
          const lead = leadStyle();
          const fill = isLead ? lead.fill : altInk ? colors.ink : 'none';
          const stroke = isLead ? lead.stroke : colors.ink;
          return `<path d="${s.d}" fill="${fill}" stroke="${stroke}" stroke-width="${f(
            isLead ? lead.width : sw * 1.6
          )}" stroke-linejoin="round"/>`;
        })
        .join('');

      if (b < maxMasks - 1) {
        const maskId = `${ctx.idp}-trail-occ-${b}`;
        const nearer = bandSilhouettes.slice(b + 1).filter(Boolean).join(' ');
        defs.push(
          `<mask id="${maskId}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${width}" height="${height}" fill="white"/><path d="${nearer}" fill="black"/></mask>`
        );
        primary.push(`<g mask="url(#${maskId})">${pathsSvg}</g>`);
      } else {
        primary.push(`<g>${pathsSvg}</g>`);
      }
    }
  }

  return {
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `${params.spine.toUpperCase()} ${params.shape.toUpperCase()} ×${count}`,
  };
}
