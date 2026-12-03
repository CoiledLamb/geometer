import { PRNG, randomSeedString } from 'mimeographist/core';
import type {
  GeneratorDraftMap,
  GeneratorId,
  GeometerDocument,
  GlobeParams,
  MeshParams,
} from '../types';

export function createDefaultDrafts(): GeneratorDraftMap {
  return {
    globe: {
      projection: 'orthographic',
      surfaceFill: 'wire',
      meridians: 14,
      parallels: 10,
      tiltX: 24,
      tiltY: 18,
      tiltZ: -16,
      backface: 'dashed',
      orbitRings: 2,
      orbitTilt: 68,
      lobes: 6,
      reticle: true,
      accentEquator: true,
    },
    tunnel: {
      style: 'funnel',
      vanishX: 0,
      vanishY: 0.08,
      rings: 18,
      ribs: 20,
      depthCurve: 1.55,
      mouthScale: 1.0,
      aperture: 0.1,
      twist: 14,
      checkerFill: false,
      solidCore: true,
      accentCore: true,
    },
    mesh: {
      surface: 'terrain',
      cols: 24,
      rows: 22,
      pitch: 44,
      yaw: -28,
      amplitude: 0.78,
      frequency: 1.8,
      twist: 0.45,
      fillMode: 'occluded',
      accentContour: true,
    },
    signal: {
      mode: 'harmonics',
      traces: 7,
      freqA: 4,
      freqB: 7,
      damping: 1.1,
      phase: 35,
      modulation: 0.48,
      filledTrace: true,
      graticule: true,
      accentPeak: true,
    },
    radar: {
      mode: 'polar',
      rings: 7,
      spokes: 12,
      offset: 0.24,
      sweepAngle: 42,
      sweepSpan: 68,
      dataPoints: 9,
      ticks: true,
      accentSweep: true,
    },
    vortex: {
      mode: 'spiral-checker',
      sectors: 24,
      tiers: 12,
      twist: 72,
      duty: 0.52,
      coreRatio: 0.14,
      warp: 0.32,
      stampFrame: true,
      accentBand: true,
    },
  };
}

export function createDefaultDocument(generator: GeneratorId = 'globe'): GeometerDocument {
  return {
    version: 1,
    activeGenerator: generator,
    seed: 'GEO-404',
    aspect: '1:1',
    paletteId: 'riso-vermilion',
    useCustomColors: false,
    transparentGround: false,
    paper: '#EFEBE1',
    ink: '#141413',
    spot: '#D93B26',
    strokeWidth: 1.8,
    padding: 56,
    scale: 1.0,
    frameStyle: 'crops',
    params: createDefaultDrafts(),
  };
}

export interface GeometerPreset {
  id: string;
  generator: GeneratorId;
  name: string;
  sub: string;
  apply: (doc: GeometerDocument) => void;
}

export const GEOMETER_PRESETS: GeometerPreset[] = [
  // GLOBE
  {
    id: 'globe-orbital',
    generator: 'globe',
    name: 'ORBITAL AXIAL',
    sub: 'Tilted sphere + dual rings',
    apply: (doc) => {
      doc.params.globe = {
        projection: 'orthographic',
        surfaceFill: 'wire',
        meridians: 14,
        parallels: 10,
        tiltX: 24,
        tiltY: 18,
        tiltZ: -16,
        backface: 'dashed',
        orbitRings: 2,
        orbitTilt: 68,
        lobes: 6,
        reticle: true,
        accentEquator: true,
      };
    },
  },
  {
    id: 'globe-checker',
    generator: 'globe',
    name: 'OP-ART SPHERE',
    sub: '3D checker + terminator',
    apply: (doc) => {
      doc.params.globe = {
        projection: 'orthographic',
        surfaceFill: 'checker',
        meridians: 10,
        parallels: 10,
        tiltX: 26,
        tiltY: 22,
        tiltZ: -18,
        backface: 'hidden',
        orbitRings: 1,
        orbitTilt: 62,
        lobes: 6,
        reticle: true,
        accentEquator: true,
      };
    },
  },
  {
    id: 'globe-lobes',
    generator: 'globe',
    name: 'SINUSOIDAL ATLAS',
    sub: '6-lobe interrupted map',
    apply: (doc) => {
      doc.params.globe = {
        projection: 'interrupted',
        surfaceFill: 'checker',
        meridians: 18,
        parallels: 10,
        tiltX: 0,
        tiltY: 0,
        tiltZ: 0,
        backface: 'hidden',
        orbitRings: 0,
        orbitTilt: 45,
        lobes: 6,
        reticle: true,
        accentEquator: true,
      };
    },
  },
  {
    id: 'globe-armillary',
    generator: 'globe',
    name: 'ECLIPSE CAGE',
    sub: 'Armillary + shadow crescent',
    apply: (doc) => {
      doc.params.globe = {
        projection: 'armillary',
        surfaceFill: 'crescent',
        meridians: 10,
        parallels: 8,
        tiltX: 30,
        tiltY: 22,
        tiltZ: 22,
        backface: 'dashed',
        orbitRings: 1,
        orbitTilt: -54,
        lobes: 5,
        reticle: true,
        accentEquator: true,
      };
    },
  },

  // TUNNEL
  {
    id: 'tunnel-well',
    generator: 'tunnel',
    name: 'SINGULARITY WELL',
    sub: '3D gravity throat + abyss',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'funnel',
        vanishX: 0,
        vanishY: 0.08,
        rings: 18,
        ribs: 20,
        depthCurve: 1.55,
        mouthScale: 1.0,
        aperture: 0.1,
        twist: 14,
        checkerFill: false,
        solidCore: true,
        accentCore: true,
      };
    },
  },
  {
    id: 'tunnel-corridor',
    generator: 'tunnel',
    name: 'CHAMBER 01',
    sub: '1-pt checker corridor',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'corridor',
        vanishX: 0.12,
        vanishY: -0.06,
        rings: 12,
        ribs: 16,
        depthCurve: 1.45,
        mouthScale: 0.96,
        aperture: 0.14,
        twist: 0,
        checkerFill: true,
        solidCore: true,
        accentCore: true,
      };
    },
  },
  {
    id: 'tunnel-horizon',
    generator: 'tunnel',
    name: 'TWIN HORIZON',
    sub: 'Eclipse beacon planes',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'horizon',
        vanishX: 0,
        vanishY: 0,
        rings: 14,
        ribs: 16,
        depthCurve: 1.8,
        mouthScale: 1.0,
        aperture: 0.12,
        twist: 0,
        checkerFill: false,
        solidCore: true,
        accentCore: true,
      };
    },
  },
  {
    id: 'tunnel-vortex',
    generator: 'tunnel',
    name: 'CHECKER FUNNEL',
    sub: 'Op-art 3D throat',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'funnel',
        vanishX: -0.1,
        vanishY: 0.16,
        rings: 16,
        ribs: 24,
        depthCurve: 1.4,
        mouthScale: 1.04,
        aperture: 0.12,
        twist: 36,
        checkerFill: true,
        solidCore: true,
        accentCore: true,
      };
    },
  },

  // MESH
  {
    id: 'mesh-ridge',
    generator: 'mesh',
    name: 'OCCLUDED RIDGE',
    sub: 'Hidden-line terrain mesh',
    apply: (doc) => {
      doc.params.mesh = {
        surface: 'terrain',
        cols: 24,
        rows: 22,
        pitch: 44,
        yaw: -28,
        amplitude: 0.78,
        frequency: 1.8,
        twist: 0.45,
        fillMode: 'occluded',
        accentContour: true,
      };
    },
  },
  {
    id: 'mesh-checker',
    generator: 'mesh',
    name: 'OP-ART TERRAIN',
    sub: 'Warped checker plane',
    apply: (doc) => {
      doc.params.mesh = {
        surface: 'terrain',
        cols: 16,
        rows: 16,
        pitch: 50,
        yaw: 32,
        amplitude: 0.92,
        frequency: 1.45,
        twist: 0.85,
        fillMode: 'checker',
        accentContour: true,
      };
    },
  },
  {
    id: 'mesh-mobius',
    generator: 'mesh',
    name: 'MÖBIUS BAND',
    sub: 'Twisted ruled ribbon',
    apply: (doc) => {
      doc.params.mesh = {
        surface: 'ribbon',
        cols: 22,
        rows: 10,
        pitch: 36,
        yaw: -18,
        amplitude: 0.65,
        frequency: 2.0,
        twist: 1.0,
        fillMode: 'occluded',
        accentContour: true,
      };
    },
  },
  {
    id: 'mesh-torus',
    generator: 'mesh',
    name: 'TOROIDAL SHELL',
    sub: 'Checker 3D torus',
    apply: (doc) => {
      doc.params.mesh = {
        surface: 'torus',
        cols: 24,
        rows: 14,
        pitch: 46,
        yaw: 24,
        amplitude: 0.55,
        frequency: 3.0,
        twist: 0.5,
        fillMode: 'checker',
        accentContour: true,
      };
    },
  },

  // SIGNAL
  {
    id: 'signal-scope',
    generator: 'signal',
    name: 'DAMPED SCOPE',
    sub: 'Harmonic decay + telemetry',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'harmonics',
        traces: 7,
        freqA: 4,
        freqB: 7,
        damping: 1.1,
        phase: 35,
        modulation: 0.48,
        filledTrace: true,
        graticule: true,
        accentPeak: true,
      };
    },
  },
  {
    id: 'signal-lissajous',
    generator: 'signal',
    name: 'PHASE KNOT 3:4',
    sub: 'Nested Lissajous loops',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'lissajous',
        traces: 6,
        freqA: 3,
        freqB: 4,
        damping: 0,
        phase: 54,
        modulation: 0.35,
        filledTrace: true,
        graticule: true,
        accentPeak: true,
      };
    },
  },
  {
    id: 'signal-spectrum',
    generator: 'signal',
    name: 'STEPPED ANALYZER',
    sub: 'Solid frequency bars',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'spectrum',
        traces: 4,
        freqA: 5,
        freqB: 3,
        damping: 1.2,
        phase: 130,
        modulation: 0.65,
        filledTrace: true,
        graticule: true,
        accentPeak: true,
      };
    },
  },
  {
    id: 'signal-wavefield',
    generator: 'signal',
    name: 'SCANLINE FIELD',
    sub: 'Alpha-clean ridge waves',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'wavefield',
        traces: 14,
        freqA: 3,
        freqB: 4,
        damping: 0.85,
        phase: 60,
        modulation: 0.55,
        filledTrace: false,
        graticule: false,
        accentPeak: true,
      };
    },
  },

  // RADAR
  {
    id: 'radar-polar',
    generator: 'radar',
    name: 'AZIMUTH PLOT',
    sub: 'Polar grid + sweep wedge',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'polar',
        rings: 7,
        spokes: 12,
        offset: 0.24,
        sweepAngle: 42,
        sweepSpan: 68,
        dataPoints: 9,
        ticks: true,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-reticle',
    generator: 'radar',
    name: 'RANGEFINDER',
    sub: 'Optical sighting reticle',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'reticle',
        rings: 6,
        spokes: 16,
        offset: 0.32,
        sweepAngle: 315,
        sweepSpan: 45,
        dataPoints: 8,
        ticks: true,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-moire',
    generator: 'radar',
    name: 'DUAL MOIRÉ',
    sub: 'Interfering ring arrays',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'interference',
        rings: 18,
        spokes: 12,
        offset: 0.22,
        sweepAngle: 22,
        sweepSpan: 60,
        dataPoints: 8,
        ticks: false,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-dense',
    generator: 'radar',
    name: 'TELEMETRY DIAL',
    sub: 'High-density polar chart',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'polar',
        rings: 11,
        spokes: 24,
        offset: 0.16,
        sweepAngle: 205,
        sweepSpan: 115,
        dataPoints: 14,
        ticks: true,
        accentSweep: true,
      };
    },
  },

  // VORTEX
  {
    id: 'vortex-spiral',
    generator: 'vortex',
    name: 'OP-ART WHIRL',
    sub: 'Spiral checker vortex',
    apply: (doc) => {
      doc.params.vortex = {
        mode: 'spiral-checker',
        sectors: 24,
        tiers: 12,
        twist: 72,
        duty: 0.52,
        coreRatio: 0.14,
        warp: 0.32,
        stampFrame: true,
        accentBand: true,
      };
    },
  },
  {
    id: 'vortex-burst',
    generator: 'vortex',
    name: 'KINETIC BURST',
    sub: 'Tapered brutalist rays',
    apply: (doc) => {
      doc.params.vortex = {
        mode: 'starburst',
        sectors: 28,
        tiers: 10,
        twist: 18,
        duty: 0.56,
        coreRatio: 0.18,
        warp: -0.25,
        stampFrame: false,
        accentBand: true,
      };
    },
  },
  {
    id: 'vortex-emblem',
    generator: 'vortex',
    name: 'INSIGNIA FOUNDRY',
    sub: 'Modular brutalist stamp',
    apply: (doc) => {
      doc.params.vortex = {
        mode: 'emblem',
        sectors: 16,
        tiers: 10,
        twist: 22,
        duty: 0.68,
        coreRatio: 0.22,
        warp: 0.1,
        stampFrame: true,
        accentBand: true,
      };
    },
  },
  {
    id: 'vortex-tunnel',
    generator: 'vortex',
    name: 'DEEP APERTURE',
    sub: 'Accelerated checker disc',
    apply: (doc) => {
      doc.params.vortex = {
        mode: 'spiral-checker',
        sectors: 32,
        tiers: 16,
        twist: -115,
        duty: 0.52,
        coreRatio: 0.08,
        warp: 0.62,
        stampFrame: false,
        accentBand: true,
      };
    },
  },
];

export function shuffleActiveGenerator(doc: GeometerDocument): void {
  const nextSeed = randomSeedString().toUpperCase().slice(0, 7);
  doc.seed = nextSeed;
  const rng = new PRNG(`shuffle:${doc.activeGenerator}:${nextSeed}`);

  if (doc.activeGenerator === 'globe') {
    const fills: GlobeParams['surfaceFill'][] = ['wire', 'checker', 'crescent'];
    const backs: GlobeParams['backface'][] = ['hidden', 'dashed', 'solid'];
    doc.params.globe = {
      projection: doc.params.globe.projection,
      surfaceFill: rng.pick(fills),
      meridians: rng.int(8, 22),
      parallels: rng.int(6, 14),
      tiltX: rng.int(-42, 46),
      tiltY: rng.int(-90, 90),
      tiltZ: rng.int(-32, 32),
      backface: rng.pick(backs),
      orbitRings: rng.int(0, 3),
      orbitTilt: rng.int(-72, 72),
      lobes: rng.int(4, 7),
      reticle: rng.next() < 0.75,
      accentEquator: true,
    };
  } else if (doc.activeGenerator === 'tunnel') {
    const style = doc.params.tunnel.style;
    doc.params.tunnel = {
      style,
      vanishX: Math.round(rng.range(-0.24, 0.24) * 100) / 100,
      vanishY: Math.round(rng.range(-0.2, 0.2) * 100) / 100,
      rings: rng.int(10, 24),
      ribs: rng.int(12, 24),
      depthCurve: Math.round(rng.range(1.1, 2.2) * 100) / 100,
      mouthScale: Math.round(rng.range(0.88, 1.12) * 100) / 100,
      aperture: Math.round(rng.range(0.06, 0.22) * 100) / 100,
      twist: style === 'horizon' ? 0 : rng.int(-45, 45),
      checkerFill: rng.next() < 0.45,
      solidCore: rng.next() < 0.65,
      accentCore: true,
    };
  } else if (doc.activeGenerator === 'mesh') {
    const fills: MeshParams['fillMode'][] = ['wireframe', 'occluded', 'checker'];
    doc.params.mesh = {
      surface: doc.params.mesh.surface,
      cols: rng.int(14, 28),
      rows: rng.int(12, 24),
      pitch: rng.int(24, 62),
      yaw: rng.int(-65, 65),
      amplitude: Math.round(rng.range(0.42, 1.05) * 100) / 100,
      frequency: Math.round(rng.range(1.1, 3.2) * 100) / 100,
      twist: Math.round(rng.range(-1.2, 1.2) * 100) / 100,
      fillMode: rng.pick(fills),
      accentContour: true,
    };
  } else if (doc.activeGenerator === 'signal') {
    const mode = doc.params.signal.mode;
    doc.params.signal = {
      mode,
      traces: mode === 'wavefield' ? rng.int(10, 18) : rng.int(4, 11),
      freqA: rng.int(2, 7),
      freqB: rng.int(3, 9),
      damping: mode === 'lissajous' ? 0 : Math.round(rng.range(0.4, 1.9) * 100) / 100,
      phase: rng.int(0, 340),
      modulation: Math.round(rng.range(0.2, 0.8) * 100) / 100,
      filledTrace: rng.next() < 0.55,
      graticule: mode !== 'wavefield' || rng.next() < 0.35,
      accentPeak: true,
    };
  } else if (doc.activeGenerator === 'radar') {
    const mode = doc.params.radar.mode;
    doc.params.radar = {
      mode,
      rings: mode === 'interference' ? rng.int(12, 22) : rng.int(5, 11),
      spokes: rng.pick([8, 12, 16, 24]),
      offset: Math.round(rng.range(0.14, 0.36) * 100) / 100,
      sweepAngle: rng.int(0, 355),
      sweepSpan: rng.int(35, 135),
      dataPoints: rng.int(6, 14),
      ticks: mode !== 'interference' || rng.next() < 0.4,
      accentSweep: true,
    };
  } else {
    doc.params.vortex = {
      mode: doc.params.vortex.mode,
      sectors: rng.pick([12, 16, 20, 24, 32]),
      tiers: rng.int(8, 16),
      twist: rng.int(-110, 110),
      duty: Math.round(rng.range(0.4, 0.68) * 100) / 100,
      coreRatio: Math.round(rng.range(0.08, 0.28) * 100) / 100,
      warp: Math.round(rng.range(-0.35, 0.58) * 100) / 100,
      stampFrame: rng.next() < 0.55,
      accentBand: true,
    };
  }
}
