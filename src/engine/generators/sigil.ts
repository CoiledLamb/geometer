import { Noise2D, PRNG } from 'mimeographist/core';
import type { GeneratedLayers, SigilParams } from '../../types';
import { clamp, f, GeneratorContext, lerp, polylineToD, Vec2 } from '../math';

type TileKind =
  | 'empty'
  | 'solid'
  | 'quarter-arc'
  | 'half-arch'
  | 'triangle'
  | 'diag-slash'
  | 'disc'
  | 'astroid-cut'
  | 'eye'
  | 'concentric'
  | 'hourglass'
  | 'pill';

function renderBauhausTile(
  kind: TileKind,
  x: number,
  y: number,
  s: number,
  rotQuad: number,
  flipX: boolean,
  flipY: boolean,
  fill: string,
  sw: number,
  spotDetail?: string
): string {
  if (kind === 'empty') return '';
  const cx = x + s * 0.5;
  const cy = y + s * 0.5;
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  const xformParts: string[] = [];
  if (flipX || flipY) {
    xformParts.push(`translate(${f(cx)} ${f(cy)}) scale(${sx} ${sy}) translate(${f(-cx)} ${f(-cy)})`);
  }
  if (rotQuad % 4 !== 0) {
    xformParts.push(`rotate(${(rotQuad % 4) * 90} ${f(cx)} ${f(cy)})`);
  }
  const rot = xformParts.length > 0 ? `transform="${xformParts.join(' ')}"` : '';
  const detailFill = spotDetail ?? fill;

  switch (kind) {
    case 'solid':
      return `<rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" fill="${fill}"/>`;
    case 'quarter-arc':
      return `<path ${rot} d="M${f(x)} ${f(y)}H${f(x + s)}A${f(s)} ${f(s)} 0 0 1 ${f(x)} ${f(
        y + s
      )}Z" fill="${fill}"/>`;
    case 'half-arch':
      return `<path ${rot} d="M${f(x)} ${f(y + s)}V${f(y + s * 0.5)}A${f(s * 0.5)} ${f(
        s * 0.5
      )} 0 0 1 ${f(x + s)} ${f(y + s * 0.5)}V${f(y + s)}Z" fill="${fill}"/>`;
    case 'triangle':
      return `<path ${rot} d="M${f(x)} ${f(y)}L${f(x + s)} ${f(y)}L${f(x)} ${f(y + s)}Z" fill="${fill}"/>`;
    case 'diag-slash':
      return `<g ${rot}><path d="M${f(x)} ${f(y + s * 0.62)}L${f(x + s * 0.62)} ${f(y)}H${f(
        x + s
      )}L${f(x)} ${f(y + s)}Z" fill="${fill}"/><path d="M${f(x + s * 0.62)} ${f(y + s)}L${f(
        x + s
      )} ${f(y + s * 0.62)}V${f(y + s)}Z" fill="${detailFill}"/></g>`;
    case 'disc':
      return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.48)}" fill="${fill}"/>`;
    case 'astroid-cut': {
      const r = s * 0.5;
      return `<path d="M${f(x)} ${f(y)}H${f(x + s)}V${f(y + s)}H${f(x)}Z M${f(cx)} ${f(
        y
      )}A${f(r)} ${f(r)} 0 0 0 ${f(x + s)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
        y + s
      )}A${f(r)} ${f(r)} 0 0 0 ${f(x)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
        y
      )}Z" fill="${fill}" fill-rule="evenodd"/>`;
    }
    case 'eye': {
      const r = s * 0.5;
      return `<g ${rot}><path d="M${f(x)} ${f(y)}H${f(x + s)}V${f(cy)}A${f(r)} ${f(
        r
      )} 0 0 0 ${f(x)} ${f(cy)}Z M${f(x)} ${f(y + s)}H${f(x + s)}V${f(cy)}A${f(r)} ${f(
        r
      )} 0 0 1 ${f(x)} ${f(cy)}Z" fill="${fill}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(
        s * 0.19
      )}" fill="${detailFill}"/></g>`;
    }
    case 'hourglass': {
      const r = s * 0.5;
      return `<path ${rot} d="M${f(x)} ${f(y)}H${f(x + s)}A${f(r)} ${f(r)} 0 0 1 ${f(cx)} ${f(
        cy
      )}A${f(r)} ${f(r)} 0 0 1 ${f(x + s)} ${f(y + s)}H${f(x)}A${f(r)} ${f(r)} 0 0 1 ${f(
        cx
      )} ${f(cy)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}Z" fill="${fill}"/>`;
    }
    case 'concentric': {
      const w = Math.max(sw * 1.4, s * 0.11);
      return `<g><rect x="${f(x + w * 0.5)}" y="${f(y + w * 0.5)}" width="${f(s - w)}" height="${f(
        s - w
      )}" fill="none" stroke="${fill}" stroke-width="${f(w)}"/><rect x="${f(
        x + s * 0.28
      )}" y="${f(y + s * 0.28)}" width="${f(s * 0.44)}" height="${f(
        s * 0.44
      )}" fill="${detailFill}"/></g>`;
    }
    case 'pill': {
      const r = s * 0.25;
      return `<rect ${rot} x="${f(x + s * 0.08)}" y="${f(y + s * 0.22)}" width="${f(
        s * 0.84
      )}" height="${f(s * 0.56)}" rx="${f(r)}" ry="${f(r)}" fill="${fill}"/>`;
    }
  }
}

export function generateSigil(params: SigilParams, ctx: GeneratorContext): GeneratedLayers {
  const defs: string[] = [];
  const grid: string[] = [];
  const primary: string[] = [];
  const accent: string[] = [];
  const reticle: string[] = [];

  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const rng = new PRNG(`sigil:${seed}`);
  const noise = new Noise2D(`sigil-n:${seed}`);
  const boxSize = radius * 1.62;
  const x0 = cx - boxSize * 0.5;
  const y0 = cy - boxSize * 0.5;
  const density = clamp(params.density, 0.15, 0.95);
  const roundness = clamp(params.roundness, 0, 1);

  if (params.mode === 'bauhaus-grid') {
    const n = Math.max(1, Math.min(8, Math.round(params.gridSize)));
    const angularPool: TileKind[] = ['triangle', 'diag-slash', 'solid', 'concentric', 'hourglass'];
    const curvedPool: TileKind[] = ['quarter-arc', 'half-arch', 'disc', 'astroid-cut', 'eye', 'pill'];

    if (n === 1) {
      // Single bold Bauhaus primitive — never empty!
      const k: TileKind =
        params.singleTile !== 'auto'
          ? params.singleTile
          : rng.next() < roundness
          ? rng.pick(curvedPool)
          : rng.pick(angularPool);
      const rot = params.singleTile !== 'auto' ? params.singleRot : rng.int(0, 3);
      const hasMultiDetail = k === 'eye' || k === 'concentric' || k === 'diag-slash';
      const svgEl = renderBauhausTile(
        k,
        x0,
        y0,
        boxSize,
        rot,
        false,
        false,
        colors.ink,
        sw,
        params.accentTiles && hasMultiDetail ? colors.spot : undefined
      );
      if (svgEl) primary.push(svgEl);
      return {
        defs,
        grid,
        primary,
        accent,
        reticle,
        metaLabel: `BAUHAUS 1×1 ${k.toUpperCase()}`,
      };
    }

    const gapPx = Math.max(0, params.gap * (boxSize / n) * 0.25);
    const cellS = (boxSize - gapPx * (n - 1)) / n;

    const pickTile = (): TileKind => {
      if (rng.next() > density) return 'empty';
      return rng.next() < roundness ? rng.pick(curvedPool) : rng.pick(angularPool);
    };

    const gridKinds: TileKind[][] = Array.from({ length: n }, () => Array(n).fill('empty'));
    const gridRots: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const gridFlipX: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
    const gridFlipY: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
    const gridSpot: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

    const halfR = params.symmetry === 'quad' || params.symmetry === 'rotational' ? Math.ceil(n / 2) : n;
    const halfC = params.symmetry !== 'free' ? Math.ceil(n / 2) : n;

    for (let r = 0; r < halfR; r++) {
      for (let c = 0; c < halfC; c++) {
        const k = pickTile();
        const rot = rng.int(0, 3);
        const spot = params.accentTiles && k !== 'empty' && rng.next() < 0.22;

        gridKinds[r][c] = k;
        gridRots[r][c] = rot;
        gridFlipX[r][c] = false;
        gridFlipY[r][c] = false;
        gridSpot[r][c] = spot;

        if (params.symmetry === 'mirror-x') {
          const mc = n - 1 - c;
          gridKinds[r][mc] = k;
          gridRots[r][mc] = rot;
          gridFlipX[r][mc] = true;
          gridFlipY[r][mc] = false;
          gridSpot[r][mc] = spot;
        } else if (params.symmetry === 'quad') {
          const mr = n - 1 - r;
          const mc = n - 1 - c;
          gridKinds[r][mc] = k;
          gridRots[r][mc] = rot;
          gridFlipX[r][mc] = true;
          gridFlipY[r][mc] = false;
          gridSpot[r][mc] = spot;

          gridKinds[mr][mc] = k;
          gridRots[mr][mc] = rot;
          gridFlipX[mr][mc] = true;
          gridFlipY[mr][mc] = true;
          gridSpot[mr][mc] = spot;

          gridKinds[mr][c] = k;
          gridRots[mr][c] = rot;
          gridFlipX[mr][c] = false;
          gridFlipY[mr][c] = true;
          gridSpot[mr][c] = spot;
        } else if (params.symmetry === 'rotational') {
          const pts: [number, number, number][] = [
            [c, n - 1 - r, (rot + 1) % 4],
            [n - 1 - r, n - 1 - c, (rot + 2) % 4],
            [n - 1 - c, r, (rot + 3) % 4],
          ];
          for (const [nr, nc, nrot] of pts) {
            if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
              gridKinds[nr][nc] = k;
              gridRots[nr][nc] = nrot;
              gridFlipX[nr][nc] = false;
              gridFlipY[nr][nc] = false;
              gridSpot[nr][nc] = spot;
            }
          }
        }
      }
    }

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const k = gridKinds[r][c];
        if (k === 'empty') continue;
        const tx = x0 + c * (cellS + gapPx);
        const ty = y0 + r * (cellS + gapPx);
        const isSpot = gridSpot[r][c];
        const svgEl = renderBauhausTile(
          k,
          tx,
          ty,
          cellS,
          gridRots[r][c],
          gridFlipX[r][c],
          gridFlipY[r][c],
          isSpot ? colors.spot : colors.ink,
          sw
        );
        if (svgEl) {
          (isSpot ? accent : primary).push(svgEl);
        }
      }
    }

    return {
      defs,
      grid,
      primary,
      accent,
      reticle,
      metaLabel: `BAUHAUS ${n}×${n} ${params.symmetry.toUpperCase()}`,
    };
  }

  if (params.mode === 'negative-stamp') {
    // 8 Iconic Swiss Single-Form Graphic Marks (Yellow Design Elements #1–#4)
    const stampIds = [
      'astroid',
      'utrack',
      'clover',
      'striped-disc',
      'pinwheel',
      'bracket',
      'maze',
      'eclipse',
    ] as const;
    const explicitIdx = stampIds.indexOf(params.stampStyle as (typeof stampIds)[number]);
    const variant = explicitIdx >= 0 ? explicitIdx : rng.int(0, 7);
    const names = [
      'ASTROID APERTURE',
      'PARALLEL U-TRACK',
      'CLOVER CROSS',
      'STRIPED DISC',
      'KINETIC PINWHEEL',
      'TARGET BRACKET',
      'STEPPED MAZE',
      'SPLIT ECLIPSE',
    ];
    const bands = Math.max(3, Math.min(14, Math.round(params.gridSize * 2)));
    const half = boxSize * 0.5;

    if (variant === 0) {
      // Astroid cutout inside bold square + center diamond/circle
      const r = half * lerp(0.55, 1.0, roundness);
      primary.push(
        `<path d="M${f(x0)} ${f(y0)}H${f(x0 + boxSize)}V${f(y0 + boxSize)}H${f(x0)}Z M${f(cx)} ${f(
          y0 + half - r
        )}A${f(r)} ${f(r)} 0 0 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
          cy + r
        )}A${f(r)} ${f(r)} 0 0 0 ${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
          y0 + half - r
        )}Z" fill="${colors.ink}" fill-rule="evenodd"/>`
      );
      if (params.accentTiles) {
        accent.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(half * 0.24 * density)}" fill="${colors.spot}"/>`
        );
      }
    } else if (variant === 1) {
      // Concentric Parallel U-Ribbon (Yellow #1 R2C2, #2 R5C8)
      const tracks = Math.max(3, Math.min(10, bands));
      const outerR = half * 0.92;
      const innerR = outerR * lerp(0.22, 0.52, 1 - density);
      const step = (outerR - innerR) / Math.max(1, tracks - 1);
      const strokeW = Math.max(sw * 1.4, step * lerp(0.38, 0.72, density));
      const topY = y0 + half * 0.08;
      const arcCy = cy + half * 0.05;
      for (let i = 0; i < tracks; i++) {
        const rr = innerR + i * step;
        const isSpot = params.accentTiles && i === 0;
        (isSpot ? accent : primary).push(
          `<path d="M${f(cx - rr)} ${f(topY)}V${f(arcCy)}A${f(rr)} ${f(rr)} 0 0 0 ${f(
            cx + rr
          )} ${f(arcCy)}V${f(topY)}" fill="none" stroke="${
            isSpot ? colors.spot : colors.ink
          }" stroke-width="${f(strokeW)}"/>`
        );
      }
    } else if (variant === 2) {
      // Rounded Swiss Cross / 4-Lobe Clover (true transparent alpha hole when spot accent is off!)
      const lobeR = half * lerp(0.28, 0.44, density);
      const offset = half * lerp(0.42, 0.54, roundness);
      const holeR = lobeR * lerp(0.32, 0.62, roundness);
      const dirs: [number, number][] = [
        [0, -offset],
        [offset, 0],
        [0, offset],
        [-offset, 0],
      ];
      const bodyParts = [
        ...dirs.map(
          ([dx, dy]) =>
            `<circle cx="${f(cx + dx)}" cy="${f(cy + dy)}" r="${f(lobeR)}" fill="${colors.ink}"/>`
        ),
        `<rect x="${f(cx - lobeR * 0.85)}" y="${f(cy - lobeR * 0.85)}" width="${f(
          lobeR * 1.7
        )}" height="${f(lobeR * 1.7)}" fill="${colors.ink}"/>`,
      ].join('');

      if (params.accentTiles) {
        primary.push(bodyParts);
        accent.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(holeR)}" fill="${colors.spot}"/>`
        );
      } else {
        const maskId = `geo-clover-cut-${seed.replace(/[^a-z0-9]/gi, '')}`;
        defs.push(
          `<mask id="${maskId}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="white"/><circle cx="${f(
            cx
          )}" cy="${f(cy)}" r="${f(holeR)}" fill="black"/></mask>`
        );
        primary.push(`<g mask="url(#${maskId})">${bodyParts}</g>`);
      }
    } else if (variant === 3) {
      // Striped Optical Disc (Yellow #2 R5C3, #3 R2C6, #3 R5C8)
      const clipId = `geo-sigil-disc-${seed.replace(/[^a-z0-9]/gi, '')}`;
      const rDisc = half * 0.94;
      defs.push(`<clipPath id="${clipId}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rDisc)}"/></clipPath>`);
      const stripes = Math.max(6, bands * 2);
      const pitch = (rDisc * 2) / stripes;
      const lines: string[] = [];
      for (let i = 0; i < stripes; i++) {
        const t = i / (stripes - 1);
        const hBar = pitch * lerp(0.2, 0.82, Math.abs(t - 0.5) * 2 * roundness + (1 - roundness) * density);
        const by = cy - rDisc + i * pitch;
        lines.push(
          `<rect x="${f(cx - rDisc)}" y="${f(by)}" width="${f(rDisc * 2)}" height="${f(
            hBar
          )}" fill="${colors.ink}"/>`
        );
      }
      primary.push(`<g clip-path="url(#${clipId})">${lines.join('')}</g>`);
      if (params.accentTiles) {
        accent.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rDisc * 0.36)}" fill="none" stroke="${
            colors.spot
          }" stroke-width="${f(sw * 2.4)}"/>`
        );
      }
    } else if (variant === 4) {
      // Kinetic Rotational Pinwheel Blades (Yellow #1 R2C5, #3 R3C5, #3 R5C5)
      const blades = Math.max(4, Math.min(8, Math.round(params.gridSize) * 2));
      const stepA = (Math.PI * 2) / blades;
      const rOut = half * 0.94;
      const rIn = rOut * 0.16;
      for (let b = 0; b < blades; b++) {
        const a0 = b * stepA;
        const a1 = a0 + stepA * lerp(0.45, 0.85, density);
        const midR = rOut * lerp(0.55, 0.82, roundness);
        const x1 = cx + Math.cos(a0) * rIn;
        const y1 = cy + Math.sin(a0) * rIn;
        const x2 = cx + Math.cos(a0) * rOut;
        const y2 = cy + Math.sin(a0) * rOut;
        const x3 = cx + Math.cos(a1) * midR;
        const y3 = cy + Math.sin(a1) * midR;
        const isSpot = params.accentTiles && b === 0;
        (isSpot ? accent : primary).push(
          `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}Q${f(
            cx + Math.cos((a0 + a1) * 0.5) * rOut * 1.05
          )} ${f(cy + Math.sin((a0 + a1) * 0.5) * rOut * 1.05)} ${f(x3)} ${f(y3)}Z" fill="${
            isSpot ? colors.spot : colors.ink
          }"/>`
        );
      }
    } else if (variant === 5) {
      // Brutalist Target Bracket Frame + Crosshair (Yellow #1 R5C5, #1 R5C7, #3 R2C5)
      const arm = boxSize * lerp(0.22, 0.36, density);
      const thick = boxSize * lerp(0.08, 0.16, roundness);
      const corners: [number, number, number, number][] = [
        [x0, y0, 1, 1],
        [x0 + boxSize, y0, -1, 1],
        [x0 + boxSize, y0 + boxSize, -1, -1],
        [x0, y0 + boxSize, 1, -1],
      ];
      for (const [kx, ky, sx, sy] of corners) {
        primary.push(
          `<path d="M${f(kx)} ${f(ky)}H${f(kx + sx * arm)}V${f(ky + sy * thick)}H${f(
            kx + sx * thick
          )}V${f(ky + sy * arm)}H${f(kx)}Z" fill="${colors.ink}"/>`
        );
      }
      const cLen = boxSize * 0.34;
      accent.push(
        `<path d="M${f(cx - cLen)} ${f(cy)}H${f(cx + cLen)}M${f(cx)} ${f(cy - cLen)}V${f(
          cy + cLen
        )}" fill="none" stroke="${params.accentTiles ? colors.spot : colors.ink}" stroke-width="${f(
          thick * 0.55
        )}"/>`
      );
    } else if (variant === 6) {
      // Concentric Stepped Square Maze (Yellow #1 R2C8, #1 R4C6)
      const rings = Math.max(3, Math.min(9, bands));
      const strokeW = Math.max(sw * 1.6, (half / rings) * lerp(0.35, 0.68, density));
      for (let i = 0; i < rings; i++) {
        const u = (i + 1) / rings;
        const size = boxSize * u;
        const ox = cx - size * 0.5;
        const oy = cy - size * 0.5;
        const isSpot = params.accentTiles && i === 0;
        (isSpot ? accent : primary).push(
          `<rect x="${f(ox)}" y="${f(oy)}" width="${f(size)}" height="${f(
            size
          )}" fill="none" stroke="${isSpot ? colors.spot : colors.ink}" stroke-width="${f(
            strokeW
          )}"/>`
        );
      }
    } else {
      // Split Eclipse & Counter-Ring (Yellow #2 R2C5, #3 R3C3, #4 R1C8)
      const rOut = half * 0.94;
      primary.push(
        `<path d="M${f(cx)} ${f(cy - rOut)}A${f(rOut)} ${f(rOut)} 0 0 0 ${f(cx)} ${f(
          cy + rOut
        )}Z" fill="${colors.ink}"/>`,
        `<path d="M${f(cx)} ${f(cy - rOut)}A${f(rOut)} ${f(rOut)} 0 0 1 ${f(cx)} ${f(
          cy + rOut
        )}Z" fill="none" stroke="${colors.ink}" stroke-width="${f(sw * 2.8)}"/>`
      );
      const rSmall = rOut * lerp(0.28, 0.52, roundness);
      accent.push(
        `<circle cx="${f(cx + rSmall * 0.55)}" cy="${f(cy)}" r="${f(rSmall)}" fill="${
          params.accentTiles ? colors.spot : colors.ink
        }"/>`
      );
    }

    return { defs, grid, primary, accent, reticle, metaLabel: names[variant] };
  }

  if (params.mode === 'wave-block') {
    // Sawtooth Crowns, Offset Stepped Bars, Chevron Columns & Optical Barcodes
    const waveIds = ['sawtooth', 'offset-bars', 'chevron', 'barcode'] as const;
    const explicitWave = waveIds.indexOf(params.waveStyle as (typeof waveIds)[number]);
    const sub = explicitWave >= 0 ? explicitWave : rng.int(0, 3);
    const subNames = ['SAWTOOTH WAVE', 'OFFSET BARS', 'CHEVRON RIBBONS', 'OPTICAL BARCODE'];
    const bands = Math.max(4, Math.min(20, Math.round(params.gridSize * 2.2)));

    if (sub === 0) {
      // Stacked Sawtooth / Wavy Brutalist Stripes (Yellow #1 R1C5, #2 R2C4, #3 R1C6)
      const rowH = boxSize / bands;
      const teeth = Math.max(3, Math.round(params.gridSize * 1.5));
      for (let r = 0; r < bands; r++) {
        const yTop = y0 + r * rowH;
        const amp = rowH * lerp(0.28, 0.72, density);
        const thick = rowH * lerp(0.32, 0.68, density);
        const ptsTop: Vec2[] = [];
        const ptsBot: Vec2[] = [];
        const segs = teeth * 8;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const x = x0 + u * boxSize;
          const wave =
            roundness > 0.5
              ? Math.sin(u * Math.PI * 2 * teeth + r * 0.4)
              : ((u * teeth + (r % 2) * 0.25) % 1) * 2 - 1;
          const wy = yTop + rowH * 0.5 + wave * amp * 0.5;
          ptsTop.push({ x, y: wy - thick * 0.5 });
          ptsBot.unshift({ x, y: wy + thick * 0.5 });
        }
        const isSpot = params.accentTiles && r === Math.floor(bands * 0.5);
        (isSpot ? accent : primary).push(
          `<path d="${polylineToD([...ptsTop, ...ptsBot], true)}" fill="${
            isSpot ? colors.spot : colors.ink
          }"/>`
        );
      }
    } else if (sub === 1) {
      // Interlocking Offset Horizontal Split Bars (Yellow #4 R1C1, #2 R2C7)
      const cols = params.symmetry === 'free' ? 3 : 2;
      const colW = boxSize / cols;
      const rowH = boxSize / bands;
      const barH = rowH * lerp(0.4, 0.78, density);
      for (let c = 0; c < cols; c++) {
        const shift = (c % 2) * rowH * 0.5;
        for (let r = 0; r < bands; r++) {
          const by = y0 + r * rowH + shift;
          if (by + barH > y0 + boxSize + 2) continue;
          const isSpot = params.accentTiles && c === 1 && r === Math.floor(bands * 0.5);
          (isSpot ? accent : primary).push(
            `<rect x="${f(x0 + c * colW + params.gap * 3)}" y="${f(by)}" width="${f(
              colW - params.gap * 6
            )}" height="${f(barH)}" fill="${isSpot ? colors.spot : colors.ink}"/>`
          );
        }
      }
    } else if (sub === 2) {
      // Staggered Diagonal Chevron Columns (Yellow #1 R3C8, #2 R3C2, #4 R3C6)
      const cols = Math.max(3, Math.round(params.gridSize * 1.4));
      const colW = boxSize / cols;
      const rowH = boxSize / bands;
      for (let c = 0; c < cols; c++) {
        const dir = c % 2 === 0 ? 1 : -1;
        for (let r = 0; r < bands; r++) {
          if ((r + c) % 2 !== 0 && density < 0.72) continue;
          const bx = x0 + c * colW;
          const by = y0 + r * rowH;
          const skew = rowH * 0.45 * dir;
          const h = rowH * lerp(0.55, 0.92, density);
          const pts: Vec2[] = [
            { x: bx, y: by },
            { x: bx + colW, y: by + skew },
            { x: bx + colW, y: by + h + skew },
            { x: bx, y: by + h },
          ];
          const isSpot = params.accentTiles && c === Math.floor(cols * 0.5) && r === Math.floor(bands * 0.5);
          (isSpot ? accent : primary).push(
            `<path d="${polylineToD(pts, true)}" fill="${isSpot ? colors.spot : colors.ink}"/>`
          );
        }
      }
    } else {
      // Progressive Optical Barcode Taper (Yellow #1 R5C3, #2 R4C1, #4 R4C3)
      const bars = Math.max(10, bands * 2);
      const step = boxSize / bars;
      const splitY = y0 + boxSize * lerp(0.35, 0.65, roundness);
      for (let i = 0; i < bars; i++) {
        const u = i / (bars - 1);
        const wTop = step * lerp(0.14, 0.88, Math.pow(u, 1.3));
        const wBot = step * lerp(0.88, 0.14, Math.pow(u, 1.3));
        const bx = x0 + i * step;
        const isSpot = params.accentTiles && i === Math.floor(bars * 0.5);
        const col = isSpot ? colors.spot : colors.ink;
        (isSpot ? accent : primary).push(
          `<rect x="${f(bx)}" y="${f(y0)}" width="${f(wTop)}" height="${f(
            splitY - y0
          )}" fill="${col}"/>`,
          `<rect x="${f(bx)}" y="${f(splitY)}" width="${f(wBot)}" height="${f(
            y0 + boxSize - splitY
          )}" fill="${col}"/>`
        );
      }
    }

    return { defs, grid, primary, accent, reticle, metaLabel: subNames[sub] };
  }

  // CELLULAR / STEPPED PIXEL STAMPS & TOTEMS (087, 095, 097, 099, 108, 117 + Yellow #4 R1C5, R5C5)
  const n = Math.max(5, Math.min(19, Math.round(params.gridSize * 2 + 1)));
  const gapPx = Math.max(0, params.gap * (boxSize / n) * 0.25);
  const cellS = (boxSize - gapPx * (n - 1)) / n;
  const rxCell = cellS * 0.5 * roundness;
  const offX = rng.range(-12, 12);
  const offY = rng.range(-12, 12);
  const thresh = lerp(0.74, 0.24, density);

  const filled: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const halfR = params.symmetry === 'quad' || params.symmetry === 'rotational' ? Math.ceil(n / 2) : n;
  const halfC = params.symmetry !== 'free' ? Math.ceil(n / 2) : n;

  for (let r = 0; r < halfR; r++) {
    for (let c = 0; c < halfC; c++) {
      const nx = (c / (n - 1)) * 2 - 1;
      const ny = (r / (n - 1)) * 2 - 1;
      const dist = Math.hypot(nx, ny);
      const val =
        0.5 +
        0.5 * noise.fbm(nx * 2.4 + offX, ny * 2.4 + offY, 2) -
        dist * (params.symmetry === 'quad' ? 0.34 : 0.16);
      const on = val > thresh;
      filled[r][c] = on;

      if (params.symmetry === 'mirror-x') {
        filled[r][n - 1 - c] = on;
      } else if (params.symmetry === 'quad') {
        filled[r][n - 1 - c] = on;
        filled[n - 1 - r][c] = on;
        filled[n - 1 - r][n - 1 - c] = on;
      } else if (params.symmetry === 'rotational') {
        filled[c][n - 1 - r] = on;
        filled[n - 1 - r][n - 1 - c] = on;
        filled[n - 1 - c][r] = on;
      }
    }
  }

  // Ensure center anchor on quad/rotational totems so stamps never go empty
  const mid = Math.floor(n / 2);
  if (params.symmetry === 'quad' || params.symmetry === 'rotational') {
    filled[mid][mid] = true;
  }

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!filled[r][c]) continue;
      const tx = x0 + c * (cellS + gapPx);
      const ty = y0 + r * (cellS + gapPx);
      const isSpot = params.accentTiles && (r === mid || c === mid) && (r + c) % 3 === 0;
      (isSpot ? accent : primary).push(
        `<rect x="${f(tx)}" y="${f(ty)}" width="${f(cellS)}" height="${f(cellS)}" rx="${f(
          rxCell
        )}" ry="${f(rxCell)}" fill="${isSpot ? colors.spot : colors.ink}"/>`
      );
    }
  }

  return {
    defs,
    grid,
    primary,
    accent,
    reticle,
    metaLabel: `CELLULAR ${n}×${n} ${params.symmetry.toUpperCase()}`,
  };
}
