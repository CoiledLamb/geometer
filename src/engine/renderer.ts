import {
  GeneratedLayers,
  GeometerDocument,
  getAspectSpec,
  PlateFrameStyle,
  ResolvedPlateColors,
} from '../types';
import { generateGlobe } from './generators/globe';
import { generateMesh } from './generators/mesh';
import { generateRadar } from './generators/radar';
import { generateSigil } from './generators/sigil';
import { generateGlyph } from './generators/glyph';
import { generateChords } from './generators/chords';
import { generateSignal } from './generators/signal';
import { generateTrail } from './generators/trail';
import { generateTunnel } from './generators/tunnel';
import { generateVortex } from './generators/vortex';
import { escapeXml, f, GeneratorContext, resolvePlateColors } from './math';

/** FNV-1a, base36: a short stable fingerprint of the drawing for its SVG ids. */
function idPrefix(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `geo${(h >>> 0).toString(36)}`;
}

export interface BuiltSvgResult {
  svg: string;
  width: number;
  height: number;
  metaLabel: string;
  colors: ResolvedPlateColors;
  elementCount: number;
}

function buildPlateFrame(
  style: PlateFrameStyle,
  w: number,
  h: number,
  pad: number,
  sw: number,
  colors: ResolvedPlateColors,
  metaLabel: string,
  seed: string
): string[] {
  if (style === 'none') return [];
  const out: string[] = [];
  const m = Math.max(14, Math.min(pad * 0.55, 34));
  const hair = Math.max(0.7, sw * 0.65);

  if (style === 'hairline' || style === 'spec-plate') {
    out.push(
      `<rect x="${f(m)}" y="${f(m)}" width="${f(w - m * 2)}" height="${f(
        h - m * 2
      )}" fill="none" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`
    );
  }

  if (style === 'crops' || style === 'spec-plate') {
    const len = 18;
    const g = 5;
    const corners: [number, number, number, number][] = [
      [m, m, -1, -1],
      [w - m, m, 1, -1],
      [w - m, h - m, 1, 1],
      [m, h - m, -1, 1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      out.push(
        `<line x1="${f(cx + sx * g)}" y1="${f(cy)}" x2="${f(cx + sx * (g + len))}" y2="${f(
          cy
        )}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
        `<line x1="${f(cx)}" y1="${f(cy + sy * g)}" x2="${f(cx)}" y2="${f(
          cy + sy * (g + len)
        )}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`
      );
    }
  }

  if (style === 'spec-plate') {
    const footerY = h - m - 10;
    const fontSize = Math.max(10, Math.round(Math.min(w, h) * 0.012));
    out.push(
      `<line x1="${f(m)}" y1="${f(h - m - 26)}" x2="${f(w - m)}" y2="${f(
        h - m - 26
      )}" stroke="${colors.ink}" stroke-width="${f(hair)}"/>`,
      `<text x="${f(m + 10)}" y="${f(footerY)}" fill="${
        colors.ink
      }" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="600" letter-spacing="1.2">GEOMETER // ${escapeXml(
        metaLabel
      )}</text>`,
      `<text x="${f(w - m - 10)}" y="${f(footerY)}" fill="${
        colors.spot
      }" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="700" letter-spacing="1.2" text-anchor="end">SEED ${escapeXml(
        seed
      )}</text>`
    );
  }

  return out;
}

export function buildGeometerSvg(doc: GeometerDocument): BuiltSvgResult {
  const aspect = getAspectSpec(doc.aspect);
  const width = aspect.width;
  const height = aspect.height;
  const colors = resolvePlateColors(doc);
  const pad = Math.max(12, Math.min(220, doc.padding));
  const innerW = Math.max(120, (width - pad * 2) * doc.scale);
  const innerH = Math.max(120, (height - pad * 2) * doc.scale);
  const radius = Math.min(innerW, innerH) * 0.5;
  const cx = width * 0.5;
  const cy = doc.frameStyle === 'spec-plate' ? height * 0.5 - 12 : height * 0.5;

  const ctx: GeneratorContext = {
    width,
    height,
    cx,
    cy,
    radius,
    innerW,
    innerH,
    strokeWidth: Math.max(0.4, Math.min(18, doc.strokeWidth)),
    colors,
    seed: doc.seed || 'GEO-001',
    // same doc, same ids (exports stay reproducible); any change to the drawing, new ids
    idp: idPrefix(
      JSON.stringify([doc.activeGenerator, doc.params[doc.activeGenerator], doc.seed, width, height, colors, pad, doc.scale, doc.strokeWidth])
    ),
  };

  let layers: GeneratedLayers;
  switch (doc.activeGenerator) {
    case 'globe':
      layers = generateGlobe(doc.params.globe, ctx);
      break;
    case 'tunnel':
      layers = generateTunnel(doc.params.tunnel, ctx);
      break;
    case 'mesh':
      layers = generateMesh(doc.params.mesh, ctx);
      break;
    case 'signal':
      layers = generateSignal(doc.params.signal, ctx);
      break;
    case 'radar':
      layers = generateRadar(doc.params.radar, ctx);
      break;
    case 'vortex':
      layers = generateVortex(doc.params.vortex, ctx);
      break;
    case 'trail':
      layers = generateTrail(doc.params.trail, ctx);
      break;
    case 'sigil':
      layers = generateSigil(doc.params.sigil, ctx);
      break;
    case 'chords':
      layers = generateChords(doc.params.chords, ctx);
      break;
    case 'glyph':
      layers = generateGlyph(doc.params.glyph, ctx);
      break;
  }

  const frameEls = buildPlateFrame(
    doc.frameStyle,
    width,
    height,
    pad,
    ctx.strokeWidth,
    colors,
    layers.metaLabel,
    ctx.seed
  );

  const groundLayer = colors.paper
    ? `  <g id="layer-ground">\n    <rect width="${width}" height="${height}" fill="${colors.paper}"/>\n  </g>`
    : `  <g id="layer-ground" data-alpha="true"/>`;

  const wrapGroup = (id: string, items: string[]) =>
    items.length > 0 ? `  <g id="${id}">\n    ${items.join('\n    ')}\n  </g>` : '';

  const clipId = `${ctx.idp}-clip`;
  const contentGroups = [
    wrapGroup('layer-grid', layers.grid),
    wrapGroup('layer-primary', layers.primary),
    wrapGroup('layer-accent', layers.accent),
    wrapGroup('layer-reticle', layers.reticle),
  ]
    .filter(Boolean)
    .join('\n');

  const frameGroup = wrapGroup('layer-frame', frameEls);

  const extraDefs = layers.defs && layers.defs.length > 0 ? `\n    ${layers.defs.join('\n    ')}` : '';

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `  <title>GEOMETER — ${escapeXml(layers.metaLabel)} (${escapeXml(ctx.seed)})</title>`,
    `  <defs>\n    <clipPath id="${clipId}"><rect x="0" y="0" width="${width}" height="${height}"/></clipPath>${extraDefs}\n  </defs>`,
    groundLayer,
    `  <g id="layer-graphic" clip-path="url(#${clipId})">`,
    contentGroups,
    `  </g>`,
    frameGroup,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');

  const elementCount =
    layers.grid.length +
    layers.primary.length +
    layers.accent.length +
    layers.reticle.length +
    frameEls.length;

  return {
    svg,
    width,
    height,
    metaLabel: layers.metaLabel,
    colors,
    elementCount,
  };
}

export async function renderSvgToPngBlob(
  svgString: string,
  width: number,
  height: number,
  scale: 1 | 2 | 4
): Promise<Blob> {
  const outW = Math.round(width * scale);
  const outH = Math.round(height * scale);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode SVG for PNG export'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, outW, outH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) throw new Error('PNG encoding failed');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
