import { BENCH_FORMATS, type BenchFormatId } from 'brutalbench/formats';
import type { BenchPalette, BenchPaletteId } from 'brutalbench/palettes';

export type GeneratorId =
  | 'globe'
  | 'tunnel'
  | 'mesh'
  | 'signal'
  | 'radar'
  | 'vortex'
  | 'trail'
  | 'sigil'
  | 'glyph'
  | 'chords';

export type AspectPresetId = Exclude<BenchFormatId, 'custom'> | '3:4';

export type PlateFrameStyle = 'none' | 'hairline' | 'crops' | 'spec-plate';

export interface GlobeParams {
  projection: 'orthographic' | 'interrupted' | 'azimuthal' | 'armillary';
  surfaceFill: 'wire' | 'checker' | 'crescent';
  meridians: number;
  parallels: number;
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  backface: 'hidden' | 'dashed' | 'solid';
  orbitRings: number;
  orbitTilt: number;
  lobes: number;
  reticle: boolean;
  accentEquator: boolean;
}

export interface TunnelParams {
  style: 'corridor' | 'funnel' | 'horizon' | 'wormhole';
  section: 'rect' | 'arch' | 'octagon' | 'circle' | 'diamond';
  vanishX: number;
  vanishY: number;
  bend: number;
  rings: number;
  ribs: number;
  depthCurve: number;
  mouthScale: number;
  aperture: number;
  twist: number;
  checkerFill: boolean;
  solidCore: boolean;
  accentCore: boolean;
}

export interface MeshParams {
  surface: 'terrain' | 'ribbon' | 'torus' | 'blob' | 'geodesic' | 'primitive';
  /** Which solid when surface is 'primitive'. */
  primitive: 'cube' | 'pyramid' | 'prism' | 'cylinder' | 'cone' | 'octahedron' | 'stairs';
  /** 0 = straight sides, 1 = sides meet at the top (primitives only). */
  taper: number;
  cols: number;
  rows: number;
  pitch: number;
  yaw: number;
  amplitude: number;
  frequency: number;
  twist: number;
  fillMode: 'wireframe' | 'occluded' | 'checker';
  accentContour: boolean;
}

export interface SignalParams {
  mode: 'harmonics' | 'lissajous' | 'spectrum' | 'wavefield' | 'flowfield' | 'logic-bus';
  traces: number;
  freqA: number;
  freqB: number;
  damping: number;
  phase: number;
  modulation: number;
  filledTrace: boolean;
  graticule: boolean;
  accentPeak: boolean;
}

export interface RadarParams {
  mode: 'polar' | 'astrolabe' | 'fresnel' | 'reticle';
  rings: number;
  spokes: number;
  poles: number;
  harmonics: number;
  offset: number;
  sweepAngle: number;
  sweepSpan: number;
  dataPoints: number;
  ticks: boolean;
  accentSweep: boolean;
}

export interface VortexParams {
  mode: 'spiral-checker' | 'starburst' | 'emblem' | 'rosette' | 'knot';
  rosetteStyle: 'auto' | 'spirograph' | 'blades' | 'shells';
  emblemStyle: 'auto' | 'eclipse' | 'turret' | 'hatched' | 'monolith';
  knotP: number;
  knotQ: number;
  sectors: number;
  tiers: number;
  twist: number;
  duty: number;
  coreRatio: number;
  warp: number;
  stampFrame: boolean;
  accentBand: boolean;
}

export interface TrailParams {
  spine: 's-curve' | 'arc' | 'spiral' | 'loop' | 'fan';
  shape: 'circle' | 'square' | 'pill' | 'star' | 'triangle' | 'superellipse';
  style: 'stacked' | 'wire' | 'alternating';
  slices: number;
  spread: number;
  taper: number;
  twist: number;
  aspectRatio: number;
  accentLead: boolean;
}

export interface SigilParams {
  mode: 'bauhaus-grid' | 'negative-stamp' | 'wave-block' | 'cellular';
  stampStyle:
    | 'auto'
    | 'astroid'
    | 'utrack'
    | 'clover'
    | 'striped-disc'
    | 'pinwheel'
    | 'bracket'
    | 'maze'
    | 'eclipse';
  waveStyle: 'auto' | 'sawtooth' | 'offset-bars' | 'chevron' | 'barcode';
  singleTile:
    | 'auto'
    | 'quarter-arc'
    | 'half-arch'
    | 'triangle'
    | 'diag-slash'
    | 'eye'
    | 'hourglass'
    | 'astroid-cut'
    | 'concentric'
    | 'disc'
    | 'pill'
    | 'solid';
  singleRot: number;
  symmetry: 'quad' | 'mirror-x' | 'rotational' | 'free';
  gridSize: number;
  density: number;
  roundness: number;
  gap: number;
  accentTiles: boolean;
  /** 0 = the original drawing for a seed; higher lets the seed vary counts, angles and shapes. */
  vary: number;
  /** SOLID ink, OUTLINE strokes, or KNOCKOUT (mark cut out of an ink block). */
  treatment: 'solid' | 'outline' | 'knockout';
  /** Outer silhouette for the stamps that have one; 'native' keeps each stamp's own. */
  frame: 'native' | 'square' | 'circle' | 'hex';
  /** CELLULAR lattice: square cells (rounded toward circles) or a honeycomb of hex cells. */
  cellGrid: 'square' | 'hex';
}

export interface GlyphParams {
  mode: 'sparkle' | 'star' | 'burst' | 'asterisk' | 'flower' | 'pinwheel' | 'orbit' | 'cluster';
  style: 'solid' | 'outline' | 'echo';
  /** Tips / rays / petals / blades / orbits. */
  points: number;
  /** Pinch: inner radius for stars, ray width for asterisks, petal width, orbit flatness. */
  inner: number;
  /** Softness: sparkle concavity, rounded corners and tips, petal fullness. */
  curve: number;
  twist: number;
  /** Seed-driven irregularity: burst spikes, cluster satellites, how far grid cells wander. */
  jitter: number;
  echoes: number;
  /** 1 = a single glyph; 2–6 = an icon sheet of siblings. */
  gridSize: number;
  mixModes: boolean;
  accentCore: boolean;
}

export interface ChordsParams {
  /** ALL joins every pair of points, STAR joins each point to the one k steps on, TIMES joins i to k·i. */
  rule: 'all' | 'star' | 'times';
  /** The outline the points sit on. Polygons spread points evenly along their perimeter. */
  shape: 'circle' | 'square' | 'triangle' | 'hex';
  points: number;
  /** STAR: how many points to skip. TIMES: the multiplier (halves allowed). */
  step: number;
  /** Degrees of the outline the points sit on (a share of the perimeter for polygons). Under 360, chords bunch into crescents. */
  arc: number;
  rotation: number;
  /** Line weight, as a multiple of the plate's stroke width. */
  weight: number;
  hull: boolean;
  nodes: boolean;
  /** 1 = a single figure; 2–6 = a sheet of seeded siblings. */
  gridSize: number;
  /** How far the seed moves points, step, arc and turn (and how far sheet cells wander). */
  jitter: number;
  /** In a sheet, cells may use any rule. */
  mixRules: boolean;
  accent: boolean;
}

export interface GeneratorDraftMap {
  globe: GlobeParams;
  tunnel: TunnelParams;
  mesh: MeshParams;
  signal: SignalParams;
  radar: RadarParams;
  vortex: VortexParams;
  trail: TrailParams;
  sigil: SigilParams;
  glyph: GlyphParams;
  chords: ChordsParams;
}

export interface GeometerDocument {
  version: 1;
  activeGenerator: GeneratorId;
  seed: string;
  aspect: AspectPresetId;
  paletteId: BenchPaletteId;
  /**
   * Inline copy of the palette when it's a custom one (custom palettes live in one
   * browser's IndexedDB, so recipes carry their colors). Null for built-in/library ids.
   */
  palette: Omit<BenchPalette, 'id'> | null;
  transparentGround: boolean;
  strokeWidth: number;
  padding: number;
  scale: number;
  frameStyle: PlateFrameStyle;
  params: GeneratorDraftMap;
}

export interface ResolvedPlateColors {
  paper: string | null;
  paperSolid: string;
  ink: string;
  muted: string;
  spot: string;
}

export interface GeneratedLayers {
  defs?: string[];
  grid: string[];
  primary: string[];
  accent: string[];
  reticle: string[];
  metaLabel: string;
}

export interface AspectSpec {
  id: AspectPresetId;
  label: string;
  width: number;
  height: number;
  printNote?: string;
}

export const ASPECT_SPECS: AspectSpec[] = [
  ...BENCH_FORMATS.map((f) => ({
    id: f.id,
    label: f.label,
    width: f.width,
    height: f.height,
    printNote: f.printNote,
  })),
  { id: '3:4', label: '3:4 PRINT', width: 900, height: 1200 },
];

export function getAspectSpec(id: AspectPresetId): AspectSpec {
  return ASPECT_SPECS.find((a) => a.id === id) ?? ASPECT_SPECS[0];
}

export interface GeneratorMeta {
  id: GeneratorId;
  code: string;
  label: string;
  summary: string;
  /** Retired generators: no tab or hotkey unless a loaded recipe is using one. */
  hidden?: boolean;
}

export const GENERATOR_LIST: GeneratorMeta[] = [
  { id: 'globe', code: '01', label: 'GLOBE', summary: 'Wireframe globes, projections & orbital reticles' },
  { id: 'tunnel', code: '02', label: 'TUNNEL', summary: 'Curved vaults, wormholes, monolith planes & gravity wells' },
  { id: 'mesh', code: '03', label: 'MESH', summary: 'Terrain grids, organic blobs, geodesics & toroids' },
  { id: 'signal', code: '04', label: 'SIGNAL', summary: 'Oscilloscopes, vector flowfields, logic analyzers & spectra' },
  { id: 'chords', code: '05', label: 'CHORDS', summary: 'String art: mystic roses, star polygons, times tables & crescents' },
  { id: 'vortex', code: '06', label: 'VORTEX', summary: 'Op-art spirals, rosettes, knots & emblems' },
  { id: 'trail', code: '07', label: 'TRAIL', summary: 'Stacked slice extrusions & spine-blend ribbons' },
  { id: 'sigil', code: '08', label: 'SIGIL', summary: 'Swiss/Bauhaus modular marks & cellular pixel badges' },
  { id: 'glyph', code: '09', label: 'GLYPH', summary: 'Sparkles, stars, bursts, asterisks, petals & icon sheets' },
  // retired: CHORDS took its slot. kept so old recipes still open and render; its tab shows only while it's active
  { id: 'radar', code: 'R', label: 'RADAR', summary: 'Harmonic dials, astrolabes, Fresnel zone plates & reticles', hidden: true },
];
