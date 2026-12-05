import { PRNG, randomSeedString } from 'brutalbench/prng';
import type {
  GeneratorDraftMap,
  GeneratorId,
  GeometerDocument,
  GlobeParams,
  ChordsParams,
  GlyphParams,
  MeshParams,
  SigilParams,
  TrailParams,
  TunnelParams,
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
      section: 'arch',
      vanishX: 0,
      vanishY: 0.08,
      bend: 0.22,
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
      primitive: 'cube',
      taper: 0,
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
      poles: 2,
      harmonics: 4,
      offset: 0.24,
      sweepAngle: 42,
      sweepSpan: 68,
      dataPoints: 9,
      ticks: true,
      accentSweep: true,
    },
    vortex: {
      mode: 'spiral-checker',
      rosetteStyle: 'auto',
      emblemStyle: 'auto',
      knotP: 3,
      knotQ: 5,
      sectors: 24,
      tiers: 12,
      twist: 72,
      duty: 0.52,
      coreRatio: 0.14,
      warp: 0.32,
      stampFrame: true,
      accentBand: true,
    },
    trail: {
      spine: 's-curve',
      shape: 'circle',
      style: 'stacked',
      slices: 22,
      spread: 0.82,
      taper: 0.18,
      twist: 48,
      aspectRatio: 1.0,
      accentLead: true,
    },
    sigil: {
      mode: 'bauhaus-grid',
      stampStyle: 'auto',
      waveStyle: 'auto',
      singleTile: 'auto',
      singleRot: 0,
      symmetry: 'quad',
      gridSize: 3,
      density: 0.82,
      roundness: 0.65,
      gap: 0.08,
      accentTiles: true,
      vary: 0,
      treatment: 'solid',
      frame: 'native',
      cellGrid: 'square',
    },
    glyph: {
      mode: 'sparkle',
      style: 'solid',
      points: 4,
      inner: 0.3,
      curve: 0.7,
      twist: 0,
      jitter: 0.4,
      echoes: 5,
      gridSize: 1,
      mixModes: false,
      accentCore: true,
    },
    chords: {
      rule: 'all',
      shape: 'circle',
      points: 13,
      step: 2,
      arc: 360,
      rotation: 0,
      weight: 1,
      hull: true,
      nodes: false,
      gridSize: 1,
      jitter: 0.4,
      mixRules: false,
      accent: false,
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
    palette: null,
    transparentGround: false,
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
        section: 'circle',
        vanishX: 0,
        vanishY: 0.08,
        bend: 0,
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
    id: 'tunnel-vault',
    generator: 'tunnel',
    name: 'CONCRETE VAULT',
    sub: 'Curved arch bunker shaft',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'corridor',
        section: 'arch',
        vanishX: 0.14,
        vanishY: -0.04,
        bend: 0.32,
        rings: 14,
        ribs: 16,
        depthCurve: 1.48,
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
    id: 'tunnel-wormhole',
    generator: 'tunnel',
    name: 'OPTICAL WORMHOLE',
    sub: 'S-bend octagonal throat',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'wormhole',
        section: 'octagon',
        vanishX: -0.06,
        vanishY: 0.04,
        bend: 0.46,
        rings: 20,
        ribs: 20,
        depthCurve: 1.35,
        mouthScale: 1.0,
        aperture: 0.1,
        twist: 30,
        checkerFill: true,
        solidCore: true,
        accentCore: true,
      };
    },
  },
  {
    id: 'tunnel-monolith',
    generator: 'tunnel',
    name: 'MONOLITH PLANE',
    sub: 'Receding perspective slabs',
    apply: (doc) => {
      doc.params.tunnel = {
        style: 'horizon',
        section: 'rect',
        vanishX: 0,
        vanishY: -0.04,
        bend: 0.2,
        rings: 14,
        ribs: 16,
        depthCurve: 1.75,
        mouthScale: 1.0,
        aperture: 0.14,
        twist: 0,
        checkerFill: false,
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
        ...doc.params.mesh,
        taper: 0,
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
        ...doc.params.mesh,
        taper: 0,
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
    id: 'mesh-blob',
    generator: 'mesh',
    name: 'FINE MORPH BLOB',
    sub: 'Dense poster wireframe pear',
    apply: (doc) => {
      doc.strokeWidth = 1.0;
      doc.params.mesh = {
        ...doc.params.mesh,
        taper: 0,
        surface: 'blob',
        cols: 44,
        rows: 32,
        pitch: 22,
        yaw: -36,
        amplitude: 0.64,
        frequency: 1.15,
        twist: 0.28,
        fillMode: 'occluded',
        accentContour: false,
      };
    },
  },
  {
    id: 'mesh-geodesic',
    generator: 'mesh',
    name: 'GEODESIC CRYSTAL',
    sub: 'Subdivided polyhedron',
    apply: (doc) => {
      doc.params.mesh = {
        ...doc.params.mesh,
        taper: 0,
        surface: 'geodesic',
        cols: 20,
        rows: 16,
        pitch: 28,
        yaw: 18,
        amplitude: 0.62,
        frequency: 1.6,
        twist: 0.65,
        fillMode: 'occluded',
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
        ...doc.params.mesh,
        taper: 0,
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
        ...doc.params.mesh,
        taper: 0,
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

  ...(
    [
      ['mesh-cube', 'GRID CUBE', 'Gridded box, hidden lines', { primitive: 'cube', fillMode: 'occluded', cols: 20, rows: 20, pitch: 30, yaw: 38, amplitude: 0.55, twist: 0, taper: 0 }],
      ['mesh-tower', 'TWISTED TOWER', 'Tall box, quarter twist', { primitive: 'cube', fillMode: 'wireframe', cols: 16, rows: 40, pitch: 18, yaw: 30, amplitude: 1.3, twist: 0.9, taper: 0.25 }],
      ['mesh-pyramid', 'CHECKER PYRAMID', 'Square pyramid in checks', { primitive: 'pyramid', fillMode: 'checker', cols: 24, rows: 24, pitch: 24, yaw: 22, amplitude: 0.6, twist: 0, taper: 0 }],
      ['mesh-stack', 'COLUMN', 'Banded cylinder', { primitive: 'cylinder', fillMode: 'occluded', cols: 28, rows: 32, pitch: 28, yaw: 0, amplitude: 0.9, twist: 0, taper: 0 }],
      ['mesh-stairs', 'STAIRWELL', 'Six steps, occluded', { primitive: 'stairs', fillMode: 'occluded', cols: 12, rows: 24, pitch: 26, yaw: 34, amplitude: 0.7, twist: 0, taper: 0 }],
    ] as Array<[string, string, string, Partial<MeshParams>]>
  ).map(
    ([id, name, sub, over]): GeometerPreset => ({
      id,
      generator: 'mesh',
      name,
      sub,
      apply: (doc) => {
        doc.params.mesh = { ...createDefaultDrafts().mesh, surface: 'primitive', accentContour: true, frequency: 1.8, ...over };
      },
    })
  ),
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
  {
    id: 'signal-flowfield',
    generator: 'signal',
    name: 'DIPOLE STREAM',
    sub: 'Magnetic curl vector field',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'flowfield',
        traces: 12,
        freqA: 4,
        freqB: 2,
        damping: 0.65,
        phase: 32,
        modulation: 0.42,
        filledTrace: true,
        graticule: true,
        accentPeak: true,
      };
    },
  },
  {
    id: 'signal-logicbus',
    generator: 'signal',
    name: 'LOGIC TIMING',
    sub: 'Swiss digital bus analyzer',
    apply: (doc) => {
      doc.params.signal = {
        mode: 'logic-bus',
        traces: 8,
        freqA: 6,
        freqB: 4,
        damping: 0,
        phase: 150,
        modulation: 0.4,
        filledTrace: true,
        graticule: true,
        accentPeak: true,
      };
    },
  },

  // RADAR
  {
    id: 'radar-polar',
    generator: 'radar',
    name: 'HARMONIC DIAL',
    sub: 'Polar curve + perimeter bars',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'polar',
        rings: 7,
        spokes: 12,
        poles: 2,
        harmonics: 4,
        offset: 0.24,
        sweepAngle: 42,
        sweepSpan: 68,
        dataPoints: 10,
        ticks: true,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-astrolabe',
    generator: 'radar',
    name: 'ASTROLABE RETE',
    sub: 'Stereographic celestial dial',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'astrolabe',
        rings: 9,
        spokes: 12,
        poles: 2,
        harmonics: 4,
        offset: 0.28,
        sweepAngle: 32,
        sweepSpan: 60,
        dataPoints: 9,
        ticks: true,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-fresnel',
    generator: 'radar',
    name: 'FRESNEL ZONE',
    sub: 'Optical zone plate rings',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'fresnel',
        rings: 18,
        spokes: 8,
        poles: 1,
        harmonics: 4,
        offset: 0.22,
        sweepAngle: 15,
        sweepSpan: 60,
        dataPoints: 8,
        ticks: false,
        accentSweep: true,
      };
    },
  },
  {
    id: 'radar-moire',
    generator: 'radar',
    name: '3-POLE MOIRÉ',
    sub: 'Tri-center optical beating',
    apply: (doc) => {
      doc.params.radar = {
        mode: 'fresnel',
        rings: 16,
        spokes: 12,
        poles: 3,
        harmonics: 4,
        offset: 0.24,
        sweepAngle: 28,
        sweepSpan: 60,
        dataPoints: 8,
        ticks: false,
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
        poles: 2,
        harmonics: 4,
        offset: 0.32,
        sweepAngle: 315,
        sweepSpan: 45,
        dataPoints: 8,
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
        ...doc.params.vortex,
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
        ...doc.params.vortex,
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
    id: 'vortex-rosette',
    generator: 'vortex',
    name: 'GUILLOCHÉ RING',
    sub: 'Spirograph blade wreath',
    apply: (doc) => {
      doc.params.vortex = {
        ...doc.params.vortex,
        mode: 'rosette',
        rosetteStyle: 'blades',
        sectors: 24,
        tiers: 10,
        twist: 58,
        duty: 0.42,
        coreRatio: 0.24,
        warp: 0.2,
        stampFrame: false,
        accentBand: true,
      };
    },
  },
  {
    id: 'vortex-knot',
    generator: 'vortex',
    name: 'TORUS KNOT (3,5)',
    sub: 'Interlocking weave ring',
    apply: (doc) => {
      doc.params.vortex = {
        ...doc.params.vortex,
        mode: 'knot',
        knotP: 3,
        knotQ: 5,
        sectors: 12,
        tiers: 10,
        twist: 30,
        duty: 0.46,
        coreRatio: 0.2,
        warp: 0.15,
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
        ...doc.params.vortex,
        mode: 'emblem',
        emblemStyle: 'auto',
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

  // TRAIL
  {
    id: 'trail-sribbon',
    generator: 'trail',
    name: 'S-RIBBON STACK',
    sub: 'Extruded disc cascade',
    apply: (doc) => {
      doc.params.trail = {
        spine: 's-curve',
        shape: 'circle',
        style: 'stacked',
        slices: 22,
        spread: 0.82,
        taper: 0.18,
        twist: 48,
        aspectRatio: 1.0,
        accentLead: true,
      };
    },
  },
  {
    id: 'trail-nautilus',
    generator: 'trail',
    name: 'NAUTILUS HORN',
    sub: 'Tapered spiral shells',
    apply: (doc) => {
      doc.params.trail = {
        spine: 'spiral',
        shape: 'superellipse',
        style: 'stacked',
        slices: 26,
        spread: 0.78,
        taper: 0.72,
        twist: 160,
        aspectRatio: 1.15,
        accentLead: true,
      };
    },
  },
  {
    id: 'trail-bridge',
    generator: 'trail',
    name: 'STEPPED ARCH',
    sub: 'Zebra square bridge',
    apply: (doc) => {
      doc.params.trail = {
        spine: 'arc',
        shape: 'square',
        style: 'alternating',
        slices: 24,
        spread: 0.86,
        taper: 0.25,
        twist: 36,
        aspectRatio: 1.0,
        accentLead: true,
      };
    },
  },
  {
    id: 'trail-fan',
    generator: 'trail',
    name: 'TWISTED FAN',
    sub: 'Sculptural card sweep',
    apply: (doc) => {
      doc.params.trail = {
        spine: 'fan',
        shape: 'pill',
        style: 'wire',
        slices: 20,
        spread: 0.62,
        taper: 0.1,
        twist: 155,
        aspectRatio: 1.65,
        accentLead: true,
      };
    },
  },

  // SIGIL
  {
    id: 'sigil-bauhaus',
    generator: 'sigil',
    name: 'BAUHAUS 3×3',
    sub: 'Quad modular tile mark',
    apply: (doc) => {
      doc.params.sigil = {
        ...doc.params.sigil,
        vary: 0,
        treatment: 'solid',
        frame: 'native',
        cellGrid: 'square',
        mode: 'bauhaus-grid',
        symmetry: 'quad',
        gridSize: 3,
        density: 0.84,
        roundness: 0.65,
        gap: 0.08,
        accentTiles: true,
      };
    },
  },
  {
    id: 'sigil-stamp',
    generator: 'sigil',
    name: 'SWISS STAMP',
    sub: 'Bold negative-space icon',
    apply: (doc) => {
      doc.params.sigil = {
        ...doc.params.sigil,
        vary: 0,
        treatment: 'solid',
        frame: 'native',
        cellGrid: 'square',
        mode: 'negative-stamp',
        stampStyle: 'auto',
        symmetry: 'quad',
        gridSize: 4,
        density: 0.72,
        roundness: 0.68,
        gap: 0,
        accentTiles: true,
      };
    },
  },
  {
    id: 'sigil-wave',
    generator: 'sigil',
    name: 'WAVE BLOCK',
    sub: 'Sawtooth & split bars',
    apply: (doc) => {
      doc.params.sigil = {
        ...doc.params.sigil,
        vary: 0,
        treatment: 'solid',
        frame: 'native',
        cellGrid: 'square',
        mode: 'wave-block',
        waveStyle: 'auto',
        symmetry: 'mirror-x',
        gridSize: 4,
        density: 0.66,
        roundness: 0.35,
        gap: 0.06,
        accentTiles: true,
      };
    },
  },
  {
    id: 'sigil-cellular',
    generator: 'sigil',
    name: 'PIXEL TOTEM',
    sub: 'Symmetrical glitch block',
    apply: (doc) => {
      doc.params.sigil = {
        ...doc.params.sigil,
        vary: 0,
        treatment: 'solid',
        frame: 'native',
        cellGrid: 'square',
        mode: 'cellular',
        symmetry: 'quad',
        gridSize: 5,
        density: 0.62,
        roundness: 0,
        gap: 0.06,
        accentTiles: true,
      };
    },
  },
  // GLYPH
  ...(
    [
      ['glyph-twinkle', 'Y2K TWINKLE', 'Four-point concave sparkle', { mode: 'sparkle', style: 'solid', points: 4, inner: 0.25, curve: 0.8, twist: 0, gridSize: 1 }],
      ['glyph-seal', 'STARBURST SEAL', 'Jagged 28-spike price burst', { mode: 'burst', style: 'solid', points: 28, inner: 0.78, curve: 0, jitter: 0.55, gridSize: 1 }],
      ['glyph-echo-star', 'ECHO STAR', 'Nested 8-point outlines', { mode: 'star', style: 'echo', points: 8, inner: 0.42, curve: 0.2, echoes: 6, gridSize: 1 }],
      ['glyph-asterisk', 'HEAVY ASTERISK', 'Six bars, rounded tips', { mode: 'asterisk', style: 'solid', points: 6, inner: 0.7, curve: 1, gridSize: 1 }],
      ['glyph-bloom', 'PETAL BLOOM', 'Outlined eight-petal flower', { mode: 'flower', style: 'outline', points: 8, inner: 0.55, curve: 0.6, gridSize: 1 }],
      ['glyph-atom', 'ATOM', 'Three orbits + nucleus', { mode: 'orbit', style: 'solid', points: 3, inner: 0.32, twist: 30, gridSize: 1 }],
      ['glyph-icons', 'ICON SHEET', 'Mixed 4×4 glyph set', { mode: 'sparkle', style: 'solid', points: 6, inner: 0.4, curve: 0.5, jitter: 0.6, gridSize: 4, mixModes: true }],
    ] as Array<[string, string, string, Partial<GlyphParams>]>
  ).map(
    ([id, name, sub, over]): GeometerPreset => ({
      id,
      generator: 'glyph',
      name,
      sub,
      apply: (doc) => {
        doc.params.glyph = { ...createDefaultDrafts().glyph, ...over };
      },
    })
  ),
  // CHORDS
  ...(
    [
      ['chords-rose', 'MYSTIC ROSE', 'Every pair of 13 points', { rule: 'all', points: 13, hull: true, jitter: 0 }],
      ['chords-star', 'STAR POLYGON', '{29/12}, a dense star', { rule: 'star', points: 29, step: 12, hull: false, nodes: true, accent: true, jitter: 0 }],
      ['chords-cardioid', 'CARDIOID', 'Times table ×2 on 120 points', { rule: 'times', points: 120, step: 2, hull: true, accent: true, jitter: 0 }],
      ['chords-nephroid', 'NEPHROID', 'Times table ×3 on 90 points', { rule: 'times', points: 90, step: 3, hull: false, jitter: 0 }],
      ['chords-crescent', 'CRESCENT', 'Every pair on a 200° arc', { rule: 'all', points: 16, arc: 200, rotation: 90, hull: false, jitter: 0 }],
      ['chords-square', 'SQUARE WEAVE', 'Times ×3 on a square', { rule: 'times', shape: 'square', points: 96, step: 3, hull: true, accent: true, jitter: 0 }],
      ['chords-sheet', 'STRING SHEET', 'Mixed 5×5 set of siblings', { rule: 'all', points: 11, step: 3, gridSize: 5, mixRules: true, jitter: 0.7, hull: true }],
    ] as Array<[string, string, string, Partial<ChordsParams>]>
  ).map(
    ([id, name, sub, over]): GeometerPreset => ({
      id,
      generator: 'chords',
      name,
      sub,
      apply: (doc) => {
        doc.params.chords = { ...createDefaultDrafts().chords, ...over };
      },
    })
  ),
];

/** A fresh random seed in geometer's GEO-xxxx shape (the same one SHUFFLE uses). */
export function randomGeoSeed(): string {
  return randomSeedString('GEO-', 4);
}

/**
 * Shuffles the active generator's params (keeping its mode/projection/surface) and sets
 * `doc.seed`. Pass `seed` to make the shuffle reproducible (the seed sheet relies on this).
 */
export function shuffleActiveGenerator(doc: GeometerDocument, seed?: string): void {
  const nextSeed = seed ?? randomGeoSeed();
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
    const sections: TunnelParams['section'][] = ['rect', 'arch', 'octagon', 'circle', 'diamond'];
    doc.params.tunnel = {
      style,
      section: rng.pick(sections),
      vanishX: Math.round(rng.range(-0.24, 0.24) * 100) / 100,
      vanishY: Math.round(rng.range(-0.2, 0.2) * 100) / 100,
      bend:
        style === 'wormhole'
          ? Math.round(rng.range(-0.85, 0.85) * 100) / 100
          : style === 'corridor'
          ? Math.round(rng.range(-0.55, 0.55) * 100) / 100
          : Math.round(rng.range(-0.35, 0.35) * 100) / 100,
      rings: rng.int(10, 24),
      ribs: rng.int(12, 24),
      depthCurve: Math.round(rng.range(1.1, 2.2) * 100) / 100,
      mouthScale: Math.round(rng.range(0.88, 1.12) * 100) / 100,
      aperture: Math.round(rng.range(0.06, 0.22) * 100) / 100,
      twist: style === 'horizon' ? 0 : rng.int(-55, 55),
      checkerFill: rng.next() < 0.45,
      solidCore: rng.next() < 0.65,
      accentCore: true,
    };
  } else if (doc.activeGenerator === 'mesh') {
    const fills: MeshParams['fillMode'][] = ['wireframe', 'occluded', 'checker'];
    const isPrim = doc.params.mesh.surface === 'primitive';
    doc.params.mesh = {
      surface: doc.params.mesh.surface,
      primitive: doc.params.mesh.primitive,
      // primitives read best mostly straight: a third get a taper, a third a twist
      taper: isPrim && rng.next() < 0.33 ? Math.round(rng.range(0.2, 0.9) * 100) / 100 : 0,
      cols: rng.int(14, 28),
      rows: rng.int(12, 24),
      pitch: rng.int(24, 62),
      yaw: rng.int(-65, 65),
      amplitude: Math.round(rng.range(0.42, 1.05) * 100) / 100,
      frequency: Math.round(rng.range(1.1, 3.2) * 100) / 100,
      twist: isPrim
        ? rng.next() < 0.33
          ? Math.round(rng.range(-0.8, 0.8) * 100) / 100
          : 0
        : Math.round(rng.range(-1.2, 1.2) * 100) / 100,
      fillMode: rng.pick(fills),
      accentContour: true,
    };
  } else if (doc.activeGenerator === 'signal') {
    const mode = doc.params.signal.mode;
    doc.params.signal = {
      mode,
      traces:
        mode === 'wavefield'
          ? rng.int(10, 18)
          : mode === 'flowfield'
          ? rng.int(9, 16)
          : mode === 'logic-bus'
          ? rng.int(6, 12)
          : rng.int(4, 11),
      freqA: mode === 'flowfield' ? rng.int(2, 6) : mode === 'logic-bus' ? rng.int(4, 9) : rng.int(2, 7),
      freqB: mode === 'flowfield' ? rng.int(1, 5) : rng.int(3, 9),
      damping: mode === 'lissajous' || mode === 'logic-bus' ? 0 : Math.round(rng.range(0.4, 1.9) * 100) / 100,
      phase: rng.int(0, 340),
      modulation: Math.round(rng.range(0.2, 0.8) * 100) / 100,
      filledTrace: mode === 'flowfield' || mode === 'logic-bus' ? rng.next() < 0.72 : rng.next() < 0.55,
      graticule: mode !== 'wavefield' || rng.next() < 0.35,
      accentPeak: true,
    };
  } else if (doc.activeGenerator === 'radar') {
    const mode = doc.params.radar.mode;
    doc.params.radar = {
      mode,
      rings: mode === 'fresnel' ? rng.int(12, 22) : rng.int(6, 11),
      spokes: rng.pick([8, 12, 16, 24]),
      poles: rng.int(1, 4),
      harmonics: rng.int(2, 7),
      offset: Math.round(rng.range(0.14, 0.36) * 100) / 100,
      sweepAngle: rng.int(0, 355),
      sweepSpan: rng.int(35, 135),
      dataPoints: rng.int(6, 14),
      ticks: mode !== 'fresnel' || rng.next() < 0.4,
      accentSweep: true,
    };
  } else if (doc.activeGenerator === 'vortex') {
    const p = rng.int(2, 6);
    let q = rng.int(3, 9);
    if (p === q) q += 1;
    doc.params.vortex = {
      ...doc.params.vortex,
      mode: doc.params.vortex.mode,
      knotP: p,
      knotQ: q,
      sectors: rng.pick([12, 16, 20, 24, 32]),
      tiers: rng.int(8, 16),
      twist: rng.int(-110, 110),
      duty: Math.round(rng.range(0.4, 0.68) * 100) / 100,
      coreRatio: Math.round(rng.range(0.08, 0.28) * 100) / 100,
      warp: Math.round(rng.range(-0.35, 0.58) * 100) / 100,
      stampFrame: rng.next() < 0.55,
      accentBand: true,
    };
  } else if (doc.activeGenerator === 'trail') {
    const shapes: TrailParams['shape'][] = ['circle', 'square', 'pill', 'star', 'triangle', 'superellipse'];
    const styles: TrailParams['style'][] = ['stacked', 'wire', 'alternating'];
    const style = rng.pick(styles);
    // wire stars and long fan sweeps turn into a hairline thicket, so keep those calmer
    const spine = doc.params.trail.spine;
    const shape = rng.pick(style === 'wire' ? shapes.filter((s) => s !== 'star') : shapes);
    doc.params.trail = {
      spine,
      shape,
      style,
      slices: style === 'wire' || spine === 'fan' ? rng.int(12, 24) : rng.int(14, 34),
      spread: Math.round(rng.range(0.55, 0.96) * 100) / 100,
      taper: Math.round(rng.range(-0.45, 0.68) * 100) / 100,
      twist: spine === 'fan' ? rng.int(-110, 140) : rng.int(-150, 180),
      aspectRatio: Math.round(rng.range(0.65, 1.55) * 100) / 100,
      accentLead: true,
    };
  } else if (doc.activeGenerator === 'chords') {
    const c = doc.params.chords;
    const rule = c.gridSize > 1 && c.mixRules ? c.rule : rng.pick(['all', 'star', 'times'] as const);
    const shape = rng.pick(['circle', 'circle', 'circle', 'square', 'triangle', 'hex'] as const);
    // crescents read on a circle; on a polygon a partial outline is just a broken corner
    const crescent = shape === 'circle' && rng.next() < 0.35;
    doc.params.chords = {
      ...c,
      rule,
      shape,
      points: rule === 'all' ? rng.int(5, 18) : rule === 'star' ? rng.int(7, 31) : rng.int(36, 120),
      step: rule === 'star' ? rng.int(2, 7) : rule === 'times' ? rng.pick([2, 3, 4, 5, 7, 2.5, 3.5]) : c.step,
      arc: crescent ? rng.int(150, 260) : 360,
      rotation: crescent ? rng.pick([0, 90, 180, 270]) : 0,
      jitter: Math.round(rng.range(0.2, 0.8) * 100) / 100,
      hull: rng.next() < 0.6,
      nodes: rng.next() < 0.25,
      accent: rng.next() < 0.4,
    };
  } else if (doc.activeGenerator === 'glyph') {
    const g = doc.params.glyph;
    const pts: Record<GlyphParams['mode'], [number, number]> = {
      sparkle: [4, 8],
      star: [5, 12],
      burst: [14, 36],
      asterisk: [3, 8],
      flower: [5, 12],
      pinwheel: [3, 8],
      orbit: [2, 4],
      cluster: [4, 6],
    };
    const [lo, hi] = pts[g.mode];
    const styles: GlyphParams['style'][] = ['solid', 'solid', 'outline', 'echo'];
    doc.params.glyph = {
      ...g,
      mode: g.mode,
      style: rng.pick(styles),
      points: g.mode === 'sparkle' && rng.next() < 0.55 ? 4 : rng.int(lo, hi),
      inner: Math.round(rng.range(0.15, 0.8) * 100) / 100,
      curve: Math.round(rng.range(0, 1) * 100) / 100,
      twist: rng.pick([0, 0, 0, 15, 22.5, 45, rng.int(-60, 60)]),
      jitter: Math.round(rng.range(0.1, 0.8) * 100) / 100,
      echoes: rng.int(3, 7),
      gridSize: g.gridSize,
      mixModes: g.mixModes,
      accentCore: true,
    };
  } else {
    const syms: SigilParams['symmetry'][] = ['quad', 'mirror-x', 'rotational', 'free'];
    const isSingle = doc.params.sigil.mode === 'bauhaus-grid' && doc.params.sigil.gridSize === 1;
    doc.params.sigil = {
      ...doc.params.sigil,
      mode: doc.params.sigil.mode,
      symmetry: rng.pick(syms),
      singleRot: rng.int(0, 3),
      gridSize: isSingle
        ? 1
        : doc.params.sigil.mode === 'cellular'
        ? rng.int(2, 5)
        : rng.int(2, 5),
      // cellular fills solid quickly, so it shuffles thinner
      density:
        Math.round(
          (doc.params.sigil.mode === 'cellular' ? rng.range(0.45, 0.8) : rng.range(0.52, 0.88)) * 100
        ) / 100,
      roundness: Math.round(rng.range(0, 1) * 100) / 100,
      gap: rng.next() < 0.45 ? 0 : Math.round(rng.range(0.04, 0.14) * 100) / 100,
      accentTiles: true,
      vary: doc.params.sigil.mode === 'bauhaus-grid' ? doc.params.sigil.vary : Math.round(rng.range(0.5, 1) * 20) / 20,
      treatment: rng.pick(['solid', 'solid', 'outline', 'knockout'] as const),
      // frame shapes container stamps and every knockout block
      frame: rng.pick(['native', 'native', 'square', 'circle', 'hex'] as const),
      cellGrid: doc.params.sigil.mode === 'cellular' && rng.next() < 0.45 ? 'hex' : 'square',
    };
  }
}
