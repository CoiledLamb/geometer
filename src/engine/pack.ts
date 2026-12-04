import { buildZipBytes, type ZipEntry } from 'brutalbench/zip';
import { GENERATOR_LIST, type GeometerDocument } from '../types';
import { embedFontsInSvg } from './exportSvg';
import { buildGeometerSvg, renderSvgToPngBlob } from './renderer';

export const GEOMETER_URL = 'https://coiledlamb.github.io/geometer/';
const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';

export interface PackOptions {
  pngScale: 1 | 2 | 4;
  /** false = SVG-only pack (no png/ folder); the contact sheet is still included. Default true. */
  includePng?: boolean;
  /** Called after each plate is rasterized, for a progress readout. */
  onProgress?: (done: number, total: number) => void;
  date?: Date;
}

export interface BuiltPack {
  bytes: Uint8Array;
  fileName: string;
  plateCount: number;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** File-safe stem, unique within the pack: `globe-geo-1f7d`. */
function plateStem(doc: GeometerDocument, used: Set<string>): string {
  const base = `${doc.activeGenerator}-${doc.seed.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
  let stem = base;
  for (let n = 2; used.has(stem); n++) stem = `${base}-${n}`;
  used.add(stem);
  return stem;
}

/** Puts a CC0 license block (the RDF shape Inkscape and most editors read) right after the <title>. */
export function stampCc0(svg: string, title: string): string {
  const meta = [
    '  <metadata>',
    '    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    '      <cc:Work rdf:about="">',
    `        <dc:title>${escapeXml(title)}</dc:title>`,
    `        <dc:source>${GEOMETER_URL}</dc:source>`,
    `        <cc:license rdf:resource="${CC0_URL}"/>`,
    '      </cc:Work>',
    '    </rdf:RDF>',
    '  </metadata>',
  ].join('\n');
  const at = svg.indexOf('</title>');
  if (at < 0) return svg.replace(/(<svg[^>]*>)/, `$1\n${meta}`);
  const end = at + '</title>'.length;
  return `${svg.slice(0, end)}\n${meta}${svg.slice(end)}`;
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function licenseText(): string {
  return [
    'CC0 1.0 UNIVERSAL — PUBLIC DOMAIN DEDICATION',
    '',
    'Every file in this pack (SVG, PNG, recipe JSON and the contact sheet) was generated',
    'with GEOMETER and is dedicated to the public domain under CC0 1.0 Universal.',
    '',
    'You can copy, modify, distribute and use them, including for commercial work,',
    'without asking permission and without credit.',
    '',
    `Full legal code: ${CC0_URL}legalcode`,
    '',
    'GEOMETER itself is free software under the MIT license.',
    '',
  ].join('\n');
}

function readmeText(docs: GeometerDocument[], stems: string[], scale: number | null, when: Date): string {
  const gens = [...new Set(docs.map((d) => d.activeGenerator))]
    .map((id) => GENERATOR_LIST.find((g) => g.id === id)?.label ?? id.toUpperCase())
    .join(', ');
  return [
    `GEOMETER PACK — ${docs.length} PLATES`,
    `Made ${when.toISOString().slice(0, 10)} with ${GEOMETER_URL}`,
    `Generators: ${gens}`,
    '',
    'WHAT IS IN HERE',
    '  svg/            vector plates, ready for Illustrator, Inkscape, Figma, Affinity',
    ...(scale === null
      ? []
      : [`  png/            the same plates as ${scale}x PNG (transparent where the plate has an alpha ground)`]),
    '  recipes/        one .json per plate: drop it on GEOMETER to reopen and keep tweaking',
    '  contact-sheet.png  every plate at a glance, labelled by file name',
    '',
    'LICENSE',
    '  CC0 1.0 (public domain). Use it for anything, no credit needed. See LICENSE.txt.',
    '',
    'PLATES',
    ...stems.map((s, i) => `  ${s}  (${docs[i].aspect}, ${docs[i].paletteId}${docs[i].transparentGround ? ', alpha' : ''})`),
    '',
  ].join('\n');
}

async function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode SVG for the contact sheet'));
      el.src = url;
    });
  } finally {
    // the decoded image stays drawable after the URL is released
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** One PNG with every plate in a grid, labelled by file stem. Always on paper so it reads at a glance. */
async function buildContactSheet(svgs: string[], stems: string[], sizes: Array<[number, number]>): Promise<Blob> {
  const cols = Math.min(6, Math.max(1, Math.ceil(Math.sqrt(svgs.length))));
  const rows = Math.ceil(svgs.length / cols);
  const cell = 280;
  const gap = 24;
  const label = 22;
  const header = 64;
  const width = gap + cols * (cell + gap);
  const height = header + rows * (cell + label + gap) + gap;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#efebe2';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#141311';
  ctx.font = '600 15px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GEOMETER PACK · ${svgs.length} PLATES · CC0`, gap, header / 2);
  ctx.fillRect(gap, header - 10, width - gap * 2, 2);

  ctx.font = '12px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  for (let i = 0; i < svgs.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = gap + col * (cell + gap);
    const y = header + row * (cell + label + gap);
    const [w, h] = sizes[i];
    const k = Math.min(cell / w, cell / h);
    const dw = w * k;
    const dh = h * k;
    // checker behind every cell, so alpha plates are visibly alpha
    ctx.fillStyle = '#ddd7ca';
    ctx.fillRect(x, y, cell, cell);
    ctx.fillStyle = '#cfc8b9';
    for (let cy = 0; cy < cell; cy += 10) {
      for (let cx = (cy / 10) % 2 === 0 ? 0 : 10; cx < cell; cx += 20) ctx.fillRect(x + cx, y + cy, 10, 10);
    }
    const img = await loadSvgImage(svgs[i]);
    ctx.drawImage(img, x + (cell - dw) / 2, y + (cell - dh) / 2, dw, dh);
    ctx.strokeStyle = '#9b9485';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    ctx.fillStyle = '#4a4740';
    ctx.fillText(stems[i], x, y + cell + label / 2 + 2);
  }

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Contact sheet encoding failed'))), 'image/png')
  );
}

/**
 * Builds a ready-to-sell-style pack from plate documents: SVG + PNG + recipe per plate,
 * a contact sheet, README and CC0 LICENSE, zipped (store-only) via brutalbench/zip.
 */
export async function buildGeometerPack(docs: GeometerDocument[], opts: PackOptions): Promise<BuiltPack> {
  const when = opts.date ?? new Date();
  const includePng = opts.includePng ?? true;
  const used = new Set<string>();
  const stems: string[] = [];
  const svgs: string[] = [];
  const sizes: Array<[number, number]> = [];
  const entries: ZipEntry[] = [];

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    const stem = plateStem(doc, used);
    const built = buildGeometerSvg(doc);
    // same as single exports: inline the fonts so labels survive other apps and the PNG raster
    const withFonts = await embedFontsInSvg(built.svg);
    const svg = stampCc0(withFonts, `${stem} — GEOMETER`);
    stems.push(stem);
    svgs.push(withFonts);
    sizes.push([built.width, built.height]);

    entries.push({ name: `svg/${stem}.svg`, data: svg });
    if (includePng) {
      const png = await renderSvgToPngBlob(withFonts, built.width, built.height, opts.pngScale);
      entries.push({ name: `png/${stem}.png`, data: new Uint8Array(await png.arrayBuffer()) });
    }
    entries.push({ name: `recipes/${stem}.json`, data: `${JSON.stringify(doc, null, 2)}\n` });
    opts.onProgress?.(i + 1, docs.length);
  }

  const sheet = await buildContactSheet(svgs, stems, sizes);
  entries.unshift(
    { name: 'README.txt', data: readmeText(docs, stems, includePng ? opts.pngScale : null, when) },
    { name: 'LICENSE.txt', data: licenseText() },
    { name: 'contact-sheet.png', data: new Uint8Array(await sheet.arrayBuffer()) }
  );

  return {
    bytes: buildZipBytes(entries, { date: when }),
    fileName: `geometer-pack-${stamp(when)}.zip`,
    plateCount: docs.length,
  };
}
