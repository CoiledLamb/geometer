import { Noise2D, PRNG } from 'mimeographist/core';
import type { GeneratedLayers, SignalParams } from '../../types';
import { DEG, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

function buildGraticule(
  grid: string[],
  reticle: string[],
  x0: number,
  y0: number,
  w: number,
  h: number,
  sw: number,
  ink: string,
  muted: string
): void {
  const hair = Math.max(0.55, sw * 0.55);
  const cols = 8;
  const rows = 6;
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.5;

  grid.push(
    `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${ink}" stroke-width="${f(
      sw * 0.9
    )}"/>`
  );

  for (let c = 1; c < cols; c++) {
    const x = x0 + (c / cols) * w;
    grid.push(
      `<line x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y0 + h)}" stroke="${muted}" stroke-width="${f(
        hair
      )}" opacity="0.32" stroke-dasharray="${c === cols / 2 ? '' : '3 5'}"/>`
    );
  }
  for (let r = 1; r < rows; r++) {
    const y = y0 + (r / rows) * h;
    grid.push(
      `<line x1="${f(x0)}" y1="${f(y)}" x2="${f(x0 + w)}" y2="${f(y)}" stroke="${muted}" stroke-width="${f(
        hair
      )}" opacity="0.32" stroke-dasharray="${r === rows / 2 ? '' : '3 5'}"/>`
    );
  }

  grid.push(
    `<line x1="${f(x0)}" y1="${f(cy)}" x2="${f(x0 + w)}" y2="${f(cy)}" stroke="${ink}" stroke-width="${f(
      hair * 1.15
    )}" opacity="0.55"/>`,
    `<line x1="${f(cx)}" y1="${f(y0)}" x2="${f(cx)}" y2="${f(y0 + h)}" stroke="${ink}" stroke-width="${f(
      hair * 1.15
    )}" opacity="0.55"/>`
  );

  const ticksX = cols * 5;
  for (let i = 1; i < ticksX; i++) {
    const x = x0 + (i / ticksX) * w;
    const len = i % 5 === 0 ? 7 : 3.5;
    reticle.push(
      `<line x1="${f(x)}" y1="${f(cy - len)}" x2="${f(x)}" y2="${f(cy + len)}" stroke="${ink}" stroke-width="${f(
        hair
      )}" opacity="0.65"/>`
    );
  }
  const ticksY = rows * 5;
  for (let i = 1; i < ticksY; i++) {
    const y = y0 + (i / ticksY) * h;
    const len = i % 5 === 0 ? 7 : 3.5;
    reticle.push(
      `<line x1="${f(cx - len)}" y1="${f(y)}" x2="${f(cx + len)}" y2="${f(y)}" stroke="${ink}" stroke-width="${f(
        hair
      )}" opacity="0.65"/>`
    );
  }

  const fontSize = Math.max(9, Math.round(Math.min(w, h) * 0.014));
  for (let c = 0; c <= cols; c += 2) {
    const x = x0 + (c / cols) * w;
    reticle.push(
      `<text x="${f(x)}" y="${f(y0 + h + fontSize + 6)}" fill="${ink}" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="600" letter-spacing="0.8" text-anchor="middle" opacity="0.72">0${c}</text>`
    );
  }
  const yMarks: [string, number][] = [
    ['+1.0', y0 + (x0 < 46 ? fontSize + 2 : 2)],
    [' 0.0', x0 < 46 ? cy - fontSize * 0.7 : cy],
    ['-1.0', y0 + h - (x0 < 46 ? fontSize + 2 : 2)],
  ];
  const insideY = x0 < 46;
  for (const [lbl, ly] of yMarks) {
    reticle.push(
      `<text x="${f(insideY ? x0 + 6 : x0 - 8)}" y="${f(ly)}" fill="${ink}" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="600" text-anchor="${
        insideY ? 'start' : 'end'
      }" dominant-baseline="central" opacity="0.72">${lbl}</text>`
    );
  }
}

function clipLineAgainstHorizon(pts: Vec2[], horizonY: Float64Array): Vec2[][] {
  const segments: Vec2[][] = [];
  let cur: Vec2[] = [];

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const vis = p.y <= horizonY[i] + 0.05;
    if (i === 0) {
      if (vis) cur.push(p);
      continue;
    }
    const prev = pts[i - 1];
    const prevVis = prev.y <= horizonY[i - 1] + 0.05;

    if (vis && prevVis) {
      cur.push(p);
    } else if (prevVis && !vis) {
      const d0 = horizonY[i - 1] - prev.y;
      const d1 = p.y - horizonY[i];
      const t = d0 / Math.max(1e-6, d0 + d1);
      cur.push({ x: lerp(prev.x, p.x, t), y: lerp(prev.y, p.y, t) });
      if (cur.length >= 2) segments.push(cur);
      cur = [];
    } else if (!prevVis && vis) {
      const d0 = prev.y - horizonY[i - 1];
      const d1 = horizonY[i] - p.y;
      const t = d0 / Math.max(1e-6, d0 + d1);
      cur = [{ x: lerp(prev.x, p.x, t), y: lerp(prev.y, p.y, t) }, p];
    }
  }
  if (cur.length >= 2) segments.push(cur);
  return segments;
}

export function generateSignal(params: SignalParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, innerW, innerH, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`signal:${seed}`);
  const noise = new Noise2D(`signal-n:${seed}`);
  const traces = Math.max(1, Math.round(params.traces));
  const phaseRad = params.phase * DEG;
  const boxW = innerW * 0.86;
  const boxH = innerH * 0.74;
  const x0 = cx - boxW * 0.5;
  const y0 = cy - boxH * 0.5;

  if (params.graticule && params.mode !== 'logic-bus') {
    buildGraticule(grid, reticle, x0, y0, boxW, boxH, sw, colors.ink, colors.muted);
  }

  if (params.mode === 'flowfield') {
    // MAGNETIC DIPOLE & CURL VECTOR FLOW-FIELD STREAMLINES!
    const clipId = `geo-flow-clip-${seed.replace(/[^a-z0-9]/gi, '')}`;
    defs.push(`<clipPath id="${clipId}"><rect x="${f(x0)}" y="${f(y0)}" width="${f(boxW)}" height="${f(boxH)}"/></clipPath>`);

    const poleCount = Math.max(2, Math.min(8, Math.round(params.freqA)));
    const poles: { x: number; y: number; charge: number; swirl: number }[] = [];
    for (let i = 0; i < poleCount; i++) {
      const a = phaseRad + (i / poleCount) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const dist = 0.24 + rng.next() * 0.42;
      poles.push({
        x: cx + Math.cos(a) * boxW * 0.44 * dist,
        y: cy + Math.sin(a) * boxH * 0.44 * dist,
        charge: i % 2 === 0 ? 1 : -1,
        swirl: (params.modulation * 1.4 - 0.3) * (i % 2 === 0 ? 1 : -1),
      });
    }

    const seedOff = rng.range(-10, 10);
    const fieldVec = (x: number, y: number): Vec2 => {
      let vx = 0;
      let vy = 0;
      for (const p of poles) {
        const dx = x - p.x;
        const dy = y - p.y;
        const r2 = dx * dx + dy * dy + 620;
        const inv = 14000 / Math.pow(r2, 1.15);
        vx += (dx * p.charge - dy * p.swirl) * inv;
        vy += (dy * p.charge + dx * p.swirl) * inv;
      }
      const nx = ((x - x0) / boxW) * params.freqB * 1.1 + seedOff;
      const ny = ((y - y0) / boxH) * params.freqB * 1.1 + seedOff;
      const angle = noise.fbm(nx, ny, 2) * Math.PI * 2 + phaseRad * 0.5;
      const turb = params.modulation * 0.95;
      vx += Math.cos(angle) * turb;
      vy += Math.sin(angle) * turb;

      const mag = Math.hypot(vx, vy) || 1;
      return { x: vx / mag, y: vy / mag };
    };

    const colsSeed = Math.max(4, Math.round(Math.sqrt(traces * 4.5) * 1.25));
    const rowsSeed = Math.max(4, Math.round(Math.sqrt(traces * 4.5)));
    const maxSteps = Math.max(22, Math.round(78 - params.damping * 14));
    const stepLen = Math.min(boxW, boxH) * 0.015;
    const flowPaths: string[] = [];
    const accentPaths: string[] = [];

    for (let r = 0; r < rowsSeed; r++) {
      for (let c = 0; c < colsSeed; c++) {
        let px = x0 + ((c + 0.5) / colsSeed) * boxW + rng.range(-8, 8);
        let py = y0 + ((r + 0.5) / rowsSeed) * boxH + rng.range(-8, 8);
        const pts: Vec2[] = [{ x: px, y: py }];

        for (let s = 0; s < maxSteps; s++) {
          const v1 = fieldVec(px, py);
          const mx = px + v1.x * stepLen * 0.5;
          const my = py + v1.y * stepLen * 0.5;
          const v2 = fieldVec(mx, my);
          px += v2.x * stepLen;
          py += v2.y * stepLen;
          if (px < x0 - 12 || px > x0 + boxW + 12 || py < y0 - 12 || py > y0 + boxH + 12) break;
          pts.push({ x: px, y: py });
        }

        if (pts.length < 4) continue;
        const isHero = params.accentPeak && (r + c) % 7 === 0;
        const lineSvg = `<path d="${polylineToD(pts)}" fill="none" stroke="${
          isHero ? colors.spot : colors.ink
        }" stroke-width="${f(
          isHero ? sw * 1.45 : params.filledTrace ? sw * 1.2 : sw * 0.82
        )}" stroke-linecap="round"/>`;
        if (isHero) accentPaths.push(lineSvg);
        else flowPaths.push(lineSvg);

        // Directional arrowhead pip near midpoint
        const midIdx = Math.floor(pts.length * 0.55);
        if (params.filledTrace && midIdx > 1 && (r + c) % 2 === 0) {
          const pA = pts[midIdx - 1];
          const pB = pts[midIdx];
          const ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
          const sz = Math.max(4, sw * 2.4);
          const tip = { x: pB.x + Math.cos(ang) * sz, y: pB.y + Math.sin(ang) * sz };
          const wL = { x: pB.x + Math.cos(ang + 2.45) * sz, y: pB.y + Math.sin(ang + 2.45) * sz };
          const wR = { x: pB.x + Math.cos(ang - 2.45) * sz, y: pB.y + Math.sin(ang - 2.45) * sz };
          (isHero ? accentPaths : flowPaths).push(
            `<path d="${polylineToD([tip, wL, wR], true)}" fill="${
              isHero ? colors.spot : colors.ink
            }"/>`
          );
        }
      }
    }

    primary.push(`<g clip-path="url(#${clipId})">${flowPaths.join('')}</g>`);
    if (accentPaths.length) {
      accent.push(`<g clip-path="url(#${clipId})">${accentPaths.join('')}</g>`);
    }

    // Dipole source/sink calibration rings
    for (const p of poles) {
      const col = params.accentPeak ? colors.spot : colors.ink;
      accent.push(
        `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(sw * 4.5)}" fill="none" stroke="${col}" stroke-width="${f(
          sw * 1.15
        )}"/>`,
        p.charge > 0
          ? `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(sw * 2.1)}" fill="${col}"/>`
          : `<path d="M${f(p.x - sw * 2.4)} ${f(p.y)}H${f(p.x + sw * 2.4)}" stroke="${col}" stroke-width="${f(
              sw * 1.3
            )}"/>`
      );
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `FLOW FIELD ${poleCount}P · ${flowPaths.length} LINES`,
    };
  }

  if (params.mode === 'logic-bus') {
    // SWISS DIGITAL LOGIC ANALYZER / MULTI-CHANNEL TIMING DIAGRAM!
    const channels = Math.max(3, Math.min(16, traces));
    const clkCycles = Math.max(8, Math.min(48, Math.round(params.freqA * 3 + 6)));
    const padLeft = 48;
    const laneX0 = x0 + padLeft;
    const laneW = boxW - padLeft;
    const laneH = boxH / channels;
    const stepW = laneW / clkCycles;
    const hair = Math.max(0.55, sw * 0.55);
    const fontSize = Math.max(9, Math.round(Math.min(boxW, boxH) * 0.014));

    // Outer frame & vertical clock strobes
    if (params.graticule) {
      grid.push(
        `<rect x="${f(laneX0)}" y="${f(y0)}" width="${f(laneW)}" height="${f(
          boxH
        )}" fill="none" stroke="${colors.ink}" stroke-width="${f(sw * 0.95)}"/>`
      );
      for (let c = 1; c < clkCycles; c++) {
        const cxClk = laneX0 + c * stepW;
        const major = c % 4 === 0;
        grid.push(
          `<line x1="${f(cxClk)}" y1="${f(y0)}" x2="${f(cxClk)}" y2="${f(
            y0 + boxH
          )}" stroke="${colors.muted}" stroke-width="${f(hair)}" opacity="${
            major ? '0.45' : '0.2'
          }" stroke-dasharray="${major ? '' : '2 4'}"/>`
        );
      }
      for (let c = 0; c <= clkCycles; c += 4) {
        const cxClk = laneX0 + c * stepW;
        reticle.push(
          `<text x="${f(cxClk)}" y="${f(y0 + boxH + fontSize + 6)}" fill="${
            colors.ink
          }" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="600" text-anchor="middle" opacity="0.72">T${String(
            c
          ).padStart(2, '0')}</text>`
        );
      }
    }

    const triggerCol = Math.max(1, Math.min(clkCycles - 1, Math.round((params.phase / 360) * clkCycles)));
    const trigX = laneX0 + triggerCol * stepW;

    for (let ch = 0; ch < channels; ch++) {
      const topY = y0 + ch * laneH;
      const highY = topY + laneH * 0.22;
      const lowY = topY + laneH * 0.78;
      const isClk = ch === 0;
      const isSpotCh = params.accentPeak && ch === Math.floor(channels * 0.5);

      // Channel separator rule & monospace label
      if (ch > 0 && params.graticule) {
        grid.push(
          `<line x1="${f(laneX0)}" y1="${f(topY)}" x2="${f(laneX0 + laneW)}" y2="${f(
            topY
          )}" stroke="${colors.muted}" stroke-width="${f(hair)}" opacity="0.28"/>`
        );
      }
      reticle.push(
        `<text x="${f(laneX0 - 8)}" y="${f(topY + laneH * 0.52)}" fill="${
          isSpotCh ? colors.spot : colors.ink
        }" font-family="'IBM Plex Mono', monospace" font-size="${fontSize}" font-weight="700" text-anchor="end" dominant-baseline="central">${
          isClk ? 'CLK' : `D${String(ch - 1).padStart(2, '0')}`
        }</text>`
      );

      // Deterministic bit stream per channel
      const bits: number[] = [];
      let state = rng.int(0, 1);
      const flipProb = clamp(0.18 + params.freqB * 0.05 + params.modulation * 0.28, 0.12, 0.85);
      for (let i = 0; i < clkCycles; i++) {
        if (isClk) {
          bits.push(i % 2);
        } else {
          if (rng.next() < flipProb) state = 1 - state;
          bits.push(state);
        }
      }

      // Build crisp orthogonal square-wave trace + optional solid HIGH-state pulse blocks!
      const pts: Vec2[] = [];
      for (let i = 0; i < clkCycles; i++) {
        const bx0 = laneX0 + i * stepW;
        const bx1 = bx0 + stepW;
        const py = bits[i] === 1 ? highY : lowY;
        if (i === 0) {
          pts.push({ x: bx0, y: py });
        } else if (bits[i] !== bits[i - 1]) {
          pts.push({ x: bx0, y: py });
        }
        pts.push({ x: bx1, y: py });

        if (params.filledTrace && bits[i] === 1) {
          const col = isSpotCh ? colors.spot : colors.ink;
          (isSpotCh ? accent : grid).push(
            `<rect x="${f(bx0)}" y="${f(highY)}" width="${f(stepW)}" height="${f(
              lowY - highY
            )}" fill="${col}" fill-opacity="${isSpotCh ? '0.26' : '0.16'}"/>`
          );
        }
      }

      const traceCol = isSpotCh ? colors.spot : colors.ink;
      (isSpotCh ? accent : primary).push(
        `<path d="${polylineToD(pts)}" fill="none" stroke="${traceCol}" stroke-width="${f(
          isSpotCh || isClk ? sw * 1.45 : sw * 1.1
        )}" stroke-linejoin="miter"/>`
      );
    }

    // Trigger strobe cursor
    if (params.accentPeak) {
      accent.push(
        `<line x1="${f(trigX)}" y1="${f(y0 - 10)}" x2="${f(trigX)}" y2="${f(
          y0 + boxH + 6
        )}" stroke="${colors.spot}" stroke-width="${f(sw * 1.25)}" stroke-dasharray="5 3"/>`,
        `<path d="M${f(trigX - 6)} ${f(y0 - 14)}H${f(trigX + 6)}L${f(trigX)} ${f(
          y0 - 4
        )}Z" fill="${colors.spot}"/>`
      );
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `LOGIC BUS ${channels}CH · ${clkCycles}T`,
    };
  }

  if (params.mode === 'harmonics') {
    const samples = 220;
    const ampMax = boxH * 0.41;
    const seedPhase = rng.range(0, Math.PI * 2);

    if (params.accentPeak && params.damping > 0.08) {
      const envTop: Vec2[] = [];
      const envBot: Vec2[] = [];
      for (let i = 0; i <= 90; i++) {
        const u = i / 90;
        const x = x0 + u * boxW;
        const env = Math.exp(-params.damping * u) * ampMax;
        envTop.push({ x, y: cy - env });
        envBot.push({ x, y: cy + env });
      }
      accent.push(
        `<path d="${polylineToD(envTop)}" fill="none" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.85
        )}" stroke-dasharray="6 4"/>`,
        `<path d="${polylineToD(envBot)}" fill="none" stroke="${colors.spot}" stroke-width="${f(
          sw * 0.85
        )}" stroke-dasharray="6 4"/>`
      );
    }

    for (let t = 0; t < traces; t++) {
      const frac = traces === 1 ? 0.5 : t / (traces - 1);
      const pts: Vec2[] = [];
      const ph = phaseRad + frac * Math.PI * (0.4 + params.modulation * 1.4) + seedPhase * 0.2;
      const fA = params.freqA * (1 + (frac - 0.5) * params.modulation * 0.35);
      const fB = params.freqB;
      const traceAmp = ampMax * (1 - frac * 0.24);
      const isHero = t === 0;

      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = x0 + u * boxW;
        const decay = Math.exp(-params.damping * u);
        const carrier = Math.sin(
          u * Math.PI * 2 * fA + ph + Math.sin(u * Math.PI * 2 * fB) * params.modulation * 1.8
        );
        const harmonic =
          Math.sin(u * Math.PI * 2 * (fA + fB) * 0.5 + ph * 1.5) * 0.28 * params.modulation;
        const y = cy - (carrier + harmonic) * decay * traceAmp;
        pts.push({ x, y });
      }

      if (isHero && params.filledTrace) {
        const areaD = `${polylineToD(pts)}L${f(x0 + boxW)} ${f(cy)}L${f(x0)} ${f(cy)}Z`;
        grid.push(
          `<path d="${areaD}" fill="${
            params.accentPeak ? colors.spot : colors.ink
          }" fill-opacity="0.22" stroke="none"/>`
        );
      }

      const useSpot = isHero && params.accentPeak;
      const el = `<path d="${polylineToD(pts)}" fill="none" stroke="${
        useSpot ? colors.spot : colors.ink
      }" stroke-width="${f(
        isHero ? sw * 1.5 : sw * lerp(0.95, 0.55, frac)
      )}" stroke-linejoin="round"/>`;
      if (useSpot) accent.push(el);
      else primary.push(el);
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `HARMONIC ${params.freqA}:${params.freqB} ×${traces}`,
    };
  }

  if (params.mode === 'lissajous') {
    const rX = Math.min(boxW, boxH) * 0.43;
    const rY = rX;
    const steps = 360;
    const a = Math.max(1, params.freqA);
    const b = Math.max(1, params.freqB);

    for (let k = 0; k < traces; k++) {
      const frac = traces === 1 ? 0 : k / Math.max(1, traces - 1);
      const scale = 1 - frac * 0.48;
      const ph = phaseRad + frac * Math.PI * (0.25 + params.modulation * 0.85);
      const pts: Vec2[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        const decay = Math.exp(-params.damping * 0.12 * (i / steps));
        const mod = 1 + Math.sin(t * (a + b)) * params.modulation * 0.14;
        const x = cx + Math.sin(a * t + ph) * rX * scale * decay * mod;
        const y = cy + Math.sin(b * t) * rY * scale * decay * mod;
        pts.push({ x, y });
      }
      const isHero = k === 0;
      const closed = params.damping < 0.05;
      const fillAttr =
        isHero && params.filledTrace
          ? `fill="${colors.ink}" fill-opacity="0.16" fill-rule="evenodd"`
          : `fill="none"`;
      const el = `<path d="${polylineToD(pts, closed)}" ${fillAttr} stroke="${
        isHero && params.accentPeak ? colors.spot : colors.ink
      }" stroke-width="${f(
        isHero ? sw * 1.45 : sw * lerp(0.9, 0.55, frac)
      )}" stroke-linejoin="round"/>`;
      if (isHero && params.accentPeak) accent.push(el);
      else primary.push(el);
    }

    reticle.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(sw * 2.1)}" fill="${
        params.accentPeak ? colors.spot : colors.ink
      }"/>`
    );

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `LISSAJOUS ${a}:${b} ×${traces}`,
    };
  }

  if (params.mode === 'spectrum') {
    const bins = Math.max(10, Math.round(params.freqA * 5 + 8));
    const binW = boxW / bins;
    const baseY = y0 + boxH * 0.86;
    const maxBarH = boxH * 0.72;
    const peakCenter = 0.22 + (params.phase / 360) * 0.56;
    const seedOff = rng.range(0, 12);

    const stepPts: Vec2[] = [];
    const peakPoints: Vec2[] = [];
    let maxVal = -1;
    let maxIdx = 0;
    const vals: number[] = [];

    for (let i = 0; i < bins; i++) {
      const u = i / Math.max(1, bins - 1);
      const lobe1 = Math.exp(
        -Math.pow((u - peakCenter) / (0.14 + 0.16 / Math.max(0.5, params.damping + 0.4)), 2)
      );
      const lobe2 = 0.48 * Math.exp(-Math.pow((u - ((peakCenter + 0.36) % 0.92)) / 0.12, 2));
      const harm = 0.5 + 0.5 * Math.sin(u * Math.PI * params.freqB * 2 + phaseRad);
      const n = 0.5 + 0.5 * noise.fbm(u * 4.5 + seedOff, 1.3, 2);
      const val = Math.min(
        1,
        Math.max(0.06, lobe1 * 0.72 + lobe2 * 0.45 + harm * 0.24 * params.modulation + n * 0.28)
      );
      vals.push(val);
      if (val > maxVal) {
        maxVal = val;
        maxIdx = i;
      }
    }

    for (let i = 0; i < bins; i++) {
      const bx = x0 + i * binW;
      const bh = vals[i] * maxBarH;
      const by = baseY - bh;
      stepPts.push({ x: bx, y: by }, { x: bx + binW, y: by });
      peakPoints.push({ x: bx + binW * 0.5, y: by - 12 });

      const isPeak = i === maxIdx && params.accentPeak;
      const inset = Math.max(1.5, binW * 0.16);
      const rw = Math.max(2, binW - inset * 2);
      const solid = params.filledTrace || i % 2 === 0 || isPeak;
      const bar = solid
        ? `<rect x="${f(bx + inset)}" y="${f(by)}" width="${f(rw)}" height="${f(
            bh
          )}" fill="${isPeak ? colors.spot : colors.ink}"/>`
        : `<rect x="${f(bx + inset)}" y="${f(by)}" width="${f(rw)}" height="${f(
            bh
          )}" fill="none" stroke="${colors.ink}" stroke-width="${f(sw * 0.9)}"/>`;
      if (isPeak) accent.push(bar);
      else primary.push(bar);
    }

    const envTrace = `<path d="${polylineToD(stepPts)}" fill="none" stroke="${
      params.accentPeak ? colors.spot : colors.ink
    }" stroke-width="${f(sw * 1.25)}"/>`;
    if (params.accentPeak) accent.push(envTrace);
    else primary.push(envTrace);

    primary.push(
      `<line x1="${f(x0)}" y1="${f(baseY)}" x2="${f(x0 + boxW)}" y2="${f(baseY)}" stroke="${
        colors.ink
      }" stroke-width="${f(sw * 1.45)}"/>`
    );

    if (params.accentPeak) {
      const pk = peakPoints[maxIdx];
      accent.push(
        `<line x1="${f(pk.x)}" y1="${f(y0 + 10)}" x2="${f(pk.x)}" y2="${f(baseY)}" stroke="${
          colors.spot
        }" stroke-width="${f(sw * 0.75)}" stroke-dasharray="4 4"/>`,
        `<circle cx="${f(pk.x)}" cy="${f(pk.y)}" r="${f(sw * 2.3)}" fill="${colors.spot}"/>`
      );
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `SPECTRUM ${bins} BINS`,
    };
  }

  // STACKED INTERFERENCE WAVEFIELD
  const lines = Math.max(6, Math.round(traces * 2.2));
  const samples = 130;
  const seedOff = rng.range(-8, 8);
  const peakLineIdx = Math.floor(lines * 0.5);

  const allLines: { pts: Vec2[]; baseY: number; isAccent: boolean }[] = [];
  for (let l = 0; l < lines; l++) {
    const v = l / Math.max(1, lines - 1);
    const baseY = lerp(y0 + boxH * 0.14, y0 + boxH * 0.92, v);
    const pts: Vec2[] = [];
    const maxLift = (boxH / Math.max(4, lines)) * (3.2 + params.modulation * 3.8);

    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      const x = x0 + u * boxW;
      const centerDist = Math.abs(u - 0.5) * 2;
      const windowEnv = Math.exp(-Math.pow(centerDist, 2.2) * (1.6 + params.damping * 0.9));
      const d1 = Math.hypot((u - 0.36) * params.freqA, (v - 0.5) * params.freqB);
      const d2 = Math.hypot((u - 0.64) * params.freqA, (v - 0.5) * params.freqB);
      const interf =
        (Math.sin(d1 * Math.PI * 2 + phaseRad) + Math.sin(d2 * Math.PI * 2 - phaseRad)) * 0.5;
      const ridge = noise.fbm(u * params.freqA * 0.9 + seedOff, v * params.freqB * 0.9 + seedOff, 3);
      const disp = Math.max(0, interf * 0.55 + ridge * 0.75 + 0.45) * windowEnv * maxLift;
      pts.push({ x, y: baseY - disp });
    }
    allLines.push({ pts, baseY, isAccent: params.accentPeak && l === peakLineIdx });
  }

  if (colors.paper !== null) {
    const paperBack = colors.paper;
    for (let l = 0; l < allLines.length; l++) {
      const { pts, baseY, isAccent } = allLines[l];
      const closedD = `${polylineToD(pts)}L${f(x0 + boxW)} ${f(baseY + radius * 0.08)}L${f(x0)} ${f(
        baseY + radius * 0.08
      )}Z`;
      const fillCol = params.filledTrace && l % 2 === 0 ? colors.ink : paperBack;
      primary.push(`<path d="${closedD}" fill="${fillCol}" stroke="none"/>`);
      const strokeCol =
        isAccent ? colors.spot : params.filledTrace && l % 2 === 0 ? paperBack : colors.ink;
      const lineSvg = `<path d="${polylineToD(pts)}" fill="none" stroke="${strokeCol}" stroke-width="${f(
        isAccent ? sw * 1.65 : sw * 0.95
      )}" stroke-linejoin="round"/>`;
      if (isAccent) accent.push(lineSvg);
      else primary.push(lineSvg);
    }
  } else {
    const horizonY = new Float64Array(samples + 1);
    horizonY.fill(Infinity);
    const outPrimary: string[] = [];
    const outAccent: string[] = [];

    for (let l = allLines.length - 1; l >= 0; l--) {
      const { pts, isAccent } = allLines[l];
      const segs = clipLineAgainstHorizon(pts, horizonY);
      for (const seg of segs) {
        const lineSvg = `<path d="${polylineToD(seg)}" fill="none" stroke="${
          isAccent ? colors.spot : colors.ink
        }" stroke-width="${f(isAccent ? sw * 1.65 : sw * 0.95)}" stroke-linecap="round" stroke-linejoin="round"/>`;
        if (isAccent) outAccent.push(lineSvg);
        else outPrimary.push(lineSvg);
      }
      for (let s = 0; s <= samples; s++) {
        if (pts[s].y < horizonY[s]) horizonY[s] = pts[s].y;
      }
    }
    primary.push(...outPrimary.reverse());
    accent.push(...outAccent.reverse());
  }

  return {
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `WAVEFIELD ${lines} LINES`,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
