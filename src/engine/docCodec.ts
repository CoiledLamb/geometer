import {
  ASPECT_SPECS,
  GENERATOR_LIST,
  type GeneratorDraftMap,
  type GeometerDocument,
  type PlateFrameStyle,
} from '../types';
import { paletteFromJson } from 'brutalbench/palettes';
import { createDefaultDocument, createDefaultDrafts } from './presets';

/**
 * The doc's inline palette. Recipes from before palette v2 kept custom colors as
 * `useCustomColors` + paper/ink/spot; those become a duotone (ink over paper) with the
 * spot as its spot ink, which renders exactly as before.
 */
function readInlinePalette(
  input: Record<string, unknown>,
  hex: (v: unknown, fallback: string) => string
): GeometerDocument['palette'] {
  if (isRecord(input.palette)) {
    const p = paletteFromJson(JSON.stringify(input.palette));
    if (p) return p;
  }
  if (input.useCustomColors === true) {
    const paper = hex(input.paper, '#EFEBE1');
    return {
      name: 'CUSTOM',
      family: 'custom',
      ground: paper,
      ramp: [{ color: hex(input.ink, '#141413') }, { color: paper }],
      spots: [hex(input.spot, '#D93B26')],
    };
  }
  return null;
}

const FRAME_STYLES: PlateFrameStyle[] = ['none', 'hairline', 'crops', 'spec-plate'];
const HEX = /^#[0-9a-f]{6}$/i;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Merges a stored param block onto its defaults, keeping only keys the defaults know
 * and only values of the same primitive type (so a hand-edited or stale recipe can't
 * feed strings or NaN into a generator).
 */
function mergeParams<T extends object>(defaults: T, raw: unknown): T {
  const out = { ...defaults } as Record<string, unknown>;
  if (!isRecord(raw)) return out as T;
  for (const [key, def] of Object.entries(defaults)) {
    const v = raw[key];
    if (v === undefined || typeof v !== typeof def) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[key] = v;
  }
  return out as T;
}

/**
 * Turns anything parsed from JSON (saved draft, recipe file) into a valid document,
 * or returns null when it isn't a GEOMETER recipe at all.
 */
export function normalizeGeometerDoc(input: unknown): GeometerDocument | null {
  if (!isRecord(input) || input.version !== 1 || !isRecord(input.params)) return null;
  const base = createDefaultDocument();
  const drafts = createDefaultDrafts();
  const rawParams = input.params;

  // 'interference' was renamed to 'fresnel'
  const rawRadar = isRecord(rawParams.radar) ? { ...rawParams.radar } : undefined;
  if (rawRadar && rawRadar.mode === 'interference') rawRadar.mode = 'fresnel';

  const params: GeneratorDraftMap = {
    globe: mergeParams(drafts.globe, rawParams.globe),
    tunnel: mergeParams(drafts.tunnel, rawParams.tunnel),
    mesh: mergeParams(drafts.mesh, rawParams.mesh),
    signal: mergeParams(drafts.signal, rawParams.signal),
    radar: mergeParams(drafts.radar, rawRadar),
    vortex: mergeParams(drafts.vortex, rawParams.vortex),
    trail: mergeParams(drafts.trail, rawParams.trail),
    sigil: mergeParams(drafts.sigil, rawParams.sigil),
    glyph: mergeParams(drafts.glyph, rawParams.glyph),
    chords: mergeParams(drafts.chords, rawParams.chords),
  };

  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const str = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback);
  const hex = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v : fallback);

  return {
    version: 1,
    activeGenerator: GENERATOR_LIST.some((g) => g.id === input.activeGenerator)
      ? (input.activeGenerator as GeometerDocument['activeGenerator'])
      : base.activeGenerator,
    seed: str(input.seed, base.seed).slice(0, 16),
    aspect: ASPECT_SPECS.some((a) => a.id === input.aspect)
      ? (input.aspect as GeometerDocument['aspect'])
      : base.aspect,
    paletteId: str(input.paletteId, base.paletteId) as GeometerDocument['paletteId'],
    palette: readInlinePalette(input, hex),
    transparentGround:
      typeof input.transparentGround === 'boolean' ? input.transparentGround : base.transparentGround,
    strokeWidth: num(input.strokeWidth, base.strokeWidth),
    padding: num(input.padding, base.padding),
    scale: num(input.scale, base.scale),
    frameStyle: FRAME_STYLES.includes(input.frameStyle as PlateFrameStyle)
      ? (input.frameStyle as PlateFrameStyle)
      : base.frameStyle,
    params,
  };
}
