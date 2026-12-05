import { Noise2D, PRNG } from 'brutalbench/prng';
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

/** Outline of a frame silhouette of circumradius r (hex is flat-topped). */
function framePath(kind: 'square' | 'circle' | 'hex', cx: number, cy: number, r: number): string {
  if (kind === 'square') return `M${f(cx - r)} ${f(cy - r)}H${f(cx + r)}V${f(cy + r)}H${f(cx - r)}Z`;
  if (kind === 'circle') {
    return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;
  }
  const pts: Vec2[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return polylineToD(pts, true);
}

/**
 * Recolours every drawn shape in `el` to `col` and fattens its outline by `grow`.
 * Fills stay fills, strokes stay strokes; only colour and width change.
 */
function maskPass(el: string, col: string, grow: number): string {
  return el.replace(/<(path|rect|circle)\b([^>]*?)\/>/g, (_m, tag: string, attrs: string) => {
    const fill = /\bfill="([^"]+)"/.exec(attrs)?.[1];
    const stroke = /\bstroke="([^"]+)"/.exec(attrs)?.[1];
    const sw = /\bstroke-width="([^"]+)"/.exec(attrs)?.[1];
    const hasFill = !!fill && fill !== 'none';
    const base = stroke && stroke !== 'none' && sw ? parseFloat(sw) : 0;
    const rest = attrs.replace(/\s(fill|stroke|stroke-width|stroke-linejoin)="[^"]*"/g, '');
    const w = base + grow;
    const strokeAttrs = w > 0 ? ` stroke="${col}" stroke-width="${f(w)}" stroke-linejoin="round"` : '';
    return `<${tag}${rest} fill="${hasFill ? col : 'none'}"${strokeAttrs}/>`;
  });
}

/**
 * OUTLINE: a band of width w around the union of the shapes, painted in `col`.
 * Grown shapes (white) minus the shapes themselves (black) leave only the rim, so
 * overlapping cells and lobes read as one silhouette instead of a tangle of edges.
 */
function outlineUnion(els: string[], col: string, w: number, id: string, ctx: GeneratorContext): { def: string; el: string } | null {
  if (els.length === 0) return null;
  const grown = els.map((e) => maskPass(e, 'white', w * 2)).join('');
  const cut = els.map((e) => maskPass(e, 'black', 0)).join('');
  return {
    def: `<mask id="${id}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="black"/>${grown}${cut}</mask>`,
    el: `<rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="${col}" mask="url(#${id})"/>`,
  };
}

export function generateSigil(params: SigilParams, ctx: GeneratorContext): GeneratedLayers {
  const out = drawSigil(params, ctx);
  const treatment = params.treatment ?? 'solid';
  if (treatment === 'solid') return out;
  const { cx, cy, radius, strokeWidth: sw, colors, seed } = ctx;
  const boxSize = radius * 1.62;
  const sid = seed.replace(/[^a-z0-9]/gi, '');
  if (treatment === 'outline') {
    const w = Math.max(sw * 1.5, boxSize * 0.011);
    const inkAttr = `"${colors.ink}"`;
    const inkEls = [...out.primary, ...out.accent.filter((e) => e.includes(inkAttr))];
    const spotEls = out.accent.filter((e) => !e.includes(inkAttr));
    const ink = outlineUnion(inkEls, colors.ink, w, `geo-sigil-ol-${sid}`, ctx);
    const spot = outlineUnion(spotEls, colors.spot, w, `geo-sigil-ols-${sid}`, ctx);
    return {
      ...out,
      defs: [...(out.defs ?? []), ...(ink ? [ink.def] : []), ...(spot ? [spot.def] : [])],
      primary: ink ? [ink.el] : [],
      accent: spot ? [spot.el] : [],
    };
  }
  // KNOCKOUT: the ink mark is cut out of an ink block, so the ground shows through it
  // (a true hole on an alpha ground). Spot details stay on top.
  const frame = (params.frame ?? 'native') !== 'native' ? params.frame : 'square';
  const blockR = boxSize * (frame === 'square' ? 0.58 : 0.66);
  const id = `geo-sigil-ko-${seed.replace(/[^a-z0-9]/gi, '')}`;
  const inkAttr = `"${colors.ink}"`;
  // ink-coloured accents (spot accent off) are part of the mark, so they get cut too
  const inkAccents = out.accent.filter((e) => e.includes(inkAttr));
  // spot details drawn inside an ink element (single bauhaus tiles) are cut too, then
  // redrawn on top with their ink parts hidden, so they never land in the mask as grey
  const spotAttr = `"${colors.spot}"`;
  const spotInMark = out.primary.filter((e) => e.includes(spotAttr)).map((e) => e.split(inkAttr).join('"none"'));
  const cut = [...out.primary, ...inkAccents]
    .map((e) => e.split(inkAttr).join('"black"').split(spotAttr).join('"black"'))
    .join('');
  const defs = [
    ...(out.defs ?? []),
    `<mask id="${id}" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="white"/>${cut}</mask>`,
  ];
  return {
    ...out,
    defs,
    primary: [`<path d="${framePath(frame as 'square' | 'circle' | 'hex', cx, cy, blockR)}" fill="${colors.ink}" mask="url(#${id})"/>`],
    accent: [...spotInMark, ...out.accent.filter((e) => !inkAccents.includes(e))],
  };
}

function drawSigil(params: SigilParams, ctx: GeneratorContext): GeneratedLayers {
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
  // VARIETY draws from its own stream, so at 0 every seed renders exactly as it always has.
  const vary = clamp(params.vary ?? 0, 0, 1);
  const vrng = new PRNG(`sigil-vary:${seed}`);
  const v = (p = 1) => vary > 0 && vrng.next() < vary * p;
  const frameKind = params.frame ?? 'native';
  const framed = frameKind !== 'native';
  const rotAttr = (deg: number) => (deg ? ` transform="rotate(${deg} ${f(cx)} ${f(cy)})"` : '');
  const sid = seed.replace(/[^a-z0-9]/gi, '');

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
      let r = half * lerp(0.55, 1.0, roundness);
      if (v()) r *= vrng.range(0.72, 1);
      // a round or hex body would be cut in two by full-size astroid tips
      if (framed && frameKind !== 'square') r = Math.min(r, half * 0.8);
      const body = framed
        ? framePath(frameKind as 'square' | 'circle' | 'hex', cx, cy, frameKind === 'hex' ? half * 1.06 : half)
        : `M${f(x0)} ${f(y0)}H${f(x0 + boxSize)}V${f(y0 + boxSize)}H${f(x0)}Z`;
      const diamond = v(0.5);
      primary.push(
        `<path d="${body} M${f(cx)} ${f(
          y0 + half - r
        )}A${f(r)} ${f(r)} 0 0 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
          cy + r
        )}A${f(r)} ${f(r)} 0 0 0 ${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 0 0 ${f(cx)} ${f(
          y0 + half - r
        )}Z" fill="${colors.ink}" fill-rule="evenodd"/>`
      );
      if (params.accentTiles) {
        const ar = half * 0.24 * density;
        accent.push(
          diamond
            ? `<path d="M${f(cx)} ${f(cy - ar * 1.3)}L${f(cx + ar * 1.3)} ${f(cy)}L${f(cx)} ${f(cy + ar * 1.3)}L${f(
                cx - ar * 1.3
              )} ${f(cy)}Z" fill="${colors.spot}"/>`
            : `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(ar)}" fill="${colors.spot}"/>`
        );
      }
    } else if (variant === 1) {
      // Concentric Parallel U-Ribbon (Yellow #1 R2C2, #2 R5C8)
      const tracks = v() ? vrng.int(3, 9) : Math.max(3, Math.min(10, bands));
      const turn = rotAttr(v(0.6) ? vrng.int(1, 3) * 90 : 0);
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
          `<path${turn} d="M${f(cx - rr)} ${f(topY)}V${f(arcCy)}A${f(rr)} ${f(rr)} 0 0 0 ${f(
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
      const lobes = v() ? vrng.pick([3, 5, 6]) : 4;
      const dirs: [number, number][] =
        lobes === 4
          ? [
              [0, -offset],
              [offset, 0],
              [0, offset],
              [-offset, 0],
            ]
          : Array.from({ length: lobes }, (_, i): [number, number] => {
              const a = -Math.PI / 2 + (i / lobes) * Math.PI * 2;
              return [Math.cos(a) * offset, Math.sin(a) * offset];
            });
      const bodyParts = [
        ...dirs.map(
          ([dx, dy]) =>
            `<circle cx="${f(cx + dx)}" cy="${f(cy + dy)}" r="${f(lobeR)}" fill="${colors.ink}"/>`
        ),
        lobes === 4
          ? `<rect x="${f(cx - lobeR * 0.85)}" y="${f(cy - lobeR * 0.85)}" width="${f(
              lobeR * 1.7
            )}" height="${f(lobeR * 1.7)}" fill="${colors.ink}"/>`
          : `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(lobeR, offset * 0.8))}" fill="${colors.ink}"/>`,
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
      defs.push(
        framed
          ? `<clipPath id="${clipId}"><path d="${framePath(
              frameKind as 'square' | 'circle' | 'hex',
              cx,
              cy,
              frameKind === 'hex' ? rDisc * 1.06 : rDisc
            )}"/></clipPath>`
          : `<clipPath id="${clipId}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rDisc)}"/></clipPath>`
      );
      const angle = v(0.6) ? vrng.pick([45, 90, -45]) : 0;
      // rotated or framed stripes must reach the corners, so the stripe field grows
      const reach = angle || framed ? rDisc * 1.45 : rDisc;
      const baseStripes = v() ? vrng.int(6, 22) : Math.max(6, bands * 2);
      const stripes = reach === rDisc ? baseStripes : Math.round((baseStripes * reach) / rDisc);
      const pitch = (reach * 2) / stripes;
      const lines: string[] = [];
      for (let i = 0; i < stripes; i++) {
        const t = i / (stripes - 1);
        const hBar = pitch * lerp(0.2, 0.82, Math.abs(t - 0.5) * 2 * roundness + (1 - roundness) * density);
        const by = cy - reach + i * pitch;
        lines.push(
          `<rect x="${f(cx - reach)}" y="${f(by)}" width="${f(reach * 2)}" height="${f(
            hBar
          )}" fill="${colors.ink}"/>`
        );
      }
      primary.push(
        angle
          ? `<g clip-path="url(#${clipId})"><g${rotAttr(angle)}>${lines.join('')}</g></g>`
          : `<g clip-path="url(#${clipId})">${lines.join('')}</g>`
      );
      if (params.accentTiles) {
        accent.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rDisc * 0.36)}" fill="none" stroke="${
            colors.spot
          }" stroke-width="${f(Math.max(sw * 2.4, rDisc * 0.06))}"/>`
        );
      }
    } else if (variant === 4) {
      // Kinetic Rotational Pinwheel Blades (Yellow #1 R2C5, #3 R3C5, #3 R5C5)
      const blades = v() ? vrng.int(3, 9) : Math.max(4, Math.min(8, Math.round(params.gridSize) * 2));
      const mirror = v(0.4)
        ? ` transform="translate(${f(cx)} 0) scale(-1 1) translate(${f(-cx)} 0)"`
        : '';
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
          `<path${mirror} d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}Q${f(
            cx + Math.cos((a0 + a1) * 0.5) * rOut * 1.05
          )} ${f(cy + Math.sin((a0 + a1) * 0.5) * rOut * 1.05)} ${f(x3)} ${f(y3)}Z" fill="${
            isSpot ? colors.spot : colors.ink
          }"/>`
        );
      }
    } else if (variant === 5) {
      // Brutalist Target Bracket Frame + Crosshair (Yellow #1 R5C5, #1 R5C7, #3 R2C5)
      let arm = boxSize * lerp(0.22, 0.36, density);
      let thick = boxSize * lerp(0.08, 0.16, roundness);
      if (v()) {
        arm *= vrng.range(0.8, 1.35);
        thick *= vrng.range(0.7, 1.3);
      }
      const center = v() ? vrng.pick(['dot', 'ring', 'square'] as const) : 'cross';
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
      const cCol = params.accentTiles ? colors.spot : colors.ink;
      if (center === 'cross') {
        accent.push(
          `<path d="M${f(cx - cLen)} ${f(cy)}H${f(cx + cLen)}M${f(cx)} ${f(cy - cLen)}V${f(
            cy + cLen
          )}" fill="none" stroke="${cCol}" stroke-width="${f(thick * 0.55)}"/>`
        );
      } else if (center === 'dot') {
        accent.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(cLen * 0.42)}" fill="${cCol}"/>`);
      } else if (center === 'ring') {
        accent.push(
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(cLen * 0.55)}" fill="none" stroke="${cCol}" stroke-width="${f(
            thick * 0.55
          )}"/>`
        );
      } else {
        const q = cLen * 0.36;
        accent.push(`<rect x="${f(cx - q)}" y="${f(cy - q)}" width="${f(q * 2)}" height="${f(q * 2)}" fill="${cCol}"/>`);
      }
    } else if (variant === 6) {
      // Concentric Stepped Square Maze (Yellow #1 R2C8, #1 R4C6)
      const rings = v() ? vrng.int(3, 9) : Math.max(3, Math.min(9, bands));
      const strokeW = Math.max(sw * 1.6, (half / rings) * lerp(0.35, 0.68, density));
      for (let i = 0; i < rings; i++) {
        const u = (i + 1) / rings;
        const size = boxSize * u;
        const ox = cx - size * 0.5;
        const oy = cy - size * 0.5;
        const isSpot = params.accentTiles && i === 0;
        const col = isSpot ? colors.spot : colors.ink;
        (isSpot ? accent : primary).push(
          framed && frameKind !== 'square'
            ? `<path d="${framePath(
                frameKind as 'circle' | 'hex',
                cx,
                cy,
                size * (frameKind === 'hex' ? 0.53 : 0.5)
              )}" fill="none" stroke="${col}" stroke-width="${f(strokeW)}" stroke-linejoin="round"/>`
            : `<rect x="${f(ox)}" y="${f(oy)}" width="${f(size)}" height="${f(
                size
              )}" fill="none" stroke="${col}" stroke-width="${f(strokeW)}"/>`
        );
      }
    } else {
      // Split Eclipse & Counter-Ring (Yellow #2 R2C5, #3 R3C3, #4 R1C8)
      const rOut = half * 0.94;
      const split = v(0.6) ? vrng.pick([45, 90, 135]) : 0;
      const turn = rotAttr(split);
      if (framed && frameKind !== 'circle') {
        // the frame is split down the middle: solid left half, outlined right half
        const fr = frameKind === 'hex' ? rOut * 1.06 : rOut;
        const fd = framePath(frameKind as 'square' | 'hex', cx, cy, fr);
        const halfId = `geo-sigil-half-${sid}`;
        defs.push(
          `<clipPath id="${halfId}"><rect x="${f(cx - fr * 1.2)}" y="${f(cy - fr * 1.2)}" width="${f(
            fr * 1.2
          )}" height="${f(fr * 2.4)}"/></clipPath>`
        );
        primary.push(
          `<g${turn}><path d="${fd}" fill="${colors.ink}" clip-path="url(#${halfId})"/><path d="${fd}" fill="none" stroke="${
            colors.ink
          }" stroke-width="${f(Math.max(sw * 2.8, fr * 0.04))}" stroke-linejoin="round"/></g>`
        );
      } else {
        primary.push(
          `<path${turn} d="M${f(cx)} ${f(cy - rOut)}A${f(rOut)} ${f(rOut)} 0 0 0 ${f(cx)} ${f(
            cy + rOut
          )}Z" fill="${colors.ink}"/>`,
          `<path${turn} d="M${f(cx)} ${f(cy - rOut)}A${f(rOut)} ${f(rOut)} 0 0 1 ${f(cx)} ${f(
            cy + rOut
          )}Z" fill="none" stroke="${colors.ink}" stroke-width="${f(Math.max(sw * 2.8, rOut * 0.04))}"/>`
        );
      }
      const rSmall = rOut * lerp(0.28, 0.52, roundness);
      accent.push(
        `<circle${turn} cx="${f(cx + rSmall * 0.55)}" cy="${f(cy)}" r="${f(rSmall)}" fill="${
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
      const teeth = v() ? vrng.int(2, 9) : Math.max(3, Math.round(params.gridSize * 1.5));
      const freePhase = v(0.5);
      for (let r = 0; r < bands; r++) {
        const phase = freePhase ? vrng.next() : -1;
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
              ? Math.sin(u * Math.PI * 2 * teeth + (phase < 0 ? r * 0.4 : phase * Math.PI * 2))
              : ((u * teeth + (phase < 0 ? (r % 2) * 0.25 : phase)) % 1) * 2 - 1;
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
      const cols = v() ? vrng.int(2, 4) : params.symmetry === 'free' ? 3 : 2;
      const colW = boxSize / cols;
      const rowH = boxSize / bands;
      const barH = rowH * lerp(0.4, 0.78, density);
      const freeShift = v(0.6);
      for (let c = 0; c < cols; c++) {
        const shift = freeShift ? vrng.next() * rowH : (c % 2) * rowH * 0.5;
        for (let r = 0; r < bands; r++) {
          const by = y0 + r * rowH + shift;
          if (by + barH > y0 + boxSize + 2) continue;
          const isSpot = params.accentTiles && c === 1 && r === Math.floor(bands * 0.5);
          (isSpot ? accent : primary).push(
            `<rect x="${f(x0 + c * colW + colW * params.gap * 0.5)}" y="${f(by)}" width="${f(
              colW - colW * params.gap
            )}" height="${f(barH)}" fill="${isSpot ? colors.spot : colors.ink}"/>`
          );
        }
      }
    } else if (sub === 2) {
      // Staggered Diagonal Chevron Columns (Yellow #1 R3C8, #2 R3C2, #4 R3C6)
      const cols = v() ? vrng.int(3, 8) : Math.max(3, Math.round(params.gridSize * 1.4));
      const colW = boxSize / cols;
      const rowH = boxSize / bands;
      const skewK = v() ? vrng.range(0.2, 0.95) : 0.45;
      for (let c = 0; c < cols; c++) {
        const dir = c % 2 === 0 ? 1 : -1;
        for (let r = 0; r < bands; r++) {
          if ((r + c) % 2 !== 0 && density < 0.72) continue;
          const bx = x0 + c * colW;
          const by = y0 + r * rowH;
          const skew = rowH * skewK * dir;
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
      const bars = v() ? vrng.int(12, 40) : Math.max(10, bands * 2);
      const step = boxSize / bars;
      const splitY = y0 + boxSize * (v() ? vrng.range(0.22, 0.78) : lerp(0.35, 0.65, roundness));
      // a real barcode's widths jump around; the taper becomes the trend under the noise
      const jitter = v() ? vrng.range(0.4, 1) : 0;
      const flip = v(0.5);
      for (let i = 0; i < bars; i++) {
        const u0 = i / (bars - 1);
        const u = flip ? 1 - u0 : u0;
        let wTop = step * lerp(0.14, 0.88, Math.pow(u, 1.3));
        let wBot = step * lerp(0.88, 0.14, Math.pow(u, 1.3));
        if (jitter > 0) {
          wTop = clamp(wTop * (1 + vrng.range(-1, 1) * jitter), step * 0.1, step * 0.92);
          wBot = clamp(wBot * (1 + vrng.range(-1, 1) * jitter), step * 0.1, step * 0.92);
        }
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

  if (params.cellGrid === 'hex') {
    return drawHexCellular(params, ctx, { rng, noise, v, vrng, boxSize, density, roundness });
  }

  // CELLULAR / STEPPED PIXEL STAMPS & TOTEMS (087, 095, 097, 099, 108, 117 + Yellow #4 R1C5, R5C5)
  const n =Math.max(5, Math.min(19, Math.round(params.gridSize * 2 + 1)));
  const gapPx = Math.max(0, params.gap * (boxSize / n) * 0.25);
  const cellS = (boxSize - gapPx * (n - 1)) / n;
  const rxCell = cellS * 0.5 * roundness;
  const offX = rng.range(-12, 12);
  const offY = rng.range(-12, 12);
  const thresh = lerp(0.74, 0.24, density);
  const freq = 2.4 * (v() ? vrng.range(0.6, 1.6) : 1);
  // cell shapes change by ring (distance from the middle), so every symmetry still holds
  type CellShape = 'native' | 'dot' | 'diamond' | 'plus';
  const ringShape: CellShape[] = [];
  const shapeRings = v(0.8);
  for (let d = 0; d <= Math.floor(n / 2); d++) {
    ringShape.push(shapeRings && vrng.next() < 0.6 ? vrng.pick(['dot', 'diamond', 'plus'] as const) : 'native');
  }
  // where the spot cells land: the original centre cross, or (with variety) diagonals or one ring
  const spotPattern = v(0.7) ? vrng.pick(['diag', 'ring'] as const) : 'cross';
  const spotRing = spotPattern === 'ring' ? vrng.int(1, Math.max(1, Math.floor(n / 2))) : 0;
  const isSpotCell = (r: number, c: number, mid: number): boolean => {
    const dr = Math.abs(r - mid);
    const dc = Math.abs(c - mid);
    if (spotPattern === 'diag') return dr === dc && dr % 2 === 0;
    if (spotPattern === 'ring') return Math.max(dr, dc) === spotRing && (dr === 0 || dc === 0 || dr === dc);
    return (r === mid || c === mid) && (r + c) % 3 === 0;
  };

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
        0.5 * noise.fbm(nx * freq + offX, ny * freq + offY, 2) -
        dist * 0.34;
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

  // OUTLINE traces the union of the cells; touching cells would turn into a lattice, so they are inset to stand apart
  const inset = params.treatment === 'outline' ? Math.max(sw * 1.5, boxSize * 0.011) * 1.6 : 0;
  const cs = cellS - inset * 2;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!filled[r][c]) continue;
      const tx = x0 + c * (cellS + gapPx) + inset;
      const ty = y0 + r * (cellS + gapPx) + inset;
      const isSpot = params.accentTiles && isSpotCell(r, c, mid);
      const col = isSpot ? colors.spot : colors.ink;
      const shape = ringShape[Math.max(Math.abs(r - mid), Math.abs(c - mid))] ?? 'native';
      const ccx = tx + cs * 0.5;
      const ccy = ty + cs * 0.5;
      const h = cs * 0.5;
      let el: string;
      if (shape === 'dot') {
        el = `<circle cx="${f(ccx)}" cy="${f(ccy)}" r="${f(h)}" fill="${col}"/>`;
      } else if (shape === 'diamond') {
        el = `<path d="M${f(ccx)} ${f(ty)}L${f(tx + cs)} ${f(ccy)}L${f(ccx)} ${f(ty + cs)}L${f(tx)} ${f(
          ccy
        )}Z" fill="${col}"/>`;
      } else if (shape === 'plus') {
        const t = cs * 0.34;
        el = `<path d="M${f(ccx - t * 0.5)} ${f(ty)}H${f(ccx + t * 0.5)}V${f(ccy - t * 0.5)}H${f(tx + cs)}V${f(
          ccy + t * 0.5
        )}H${f(ccx + t * 0.5)}V${f(ty + cs)}H${f(ccx - t * 0.5)}V${f(ccy + t * 0.5)}H${f(tx)}V${f(
          ccy - t * 0.5
        )}H${f(ccx - t * 0.5)}Z" fill="${col}"/>`;
      } else {
        el = `<rect x="${f(tx)}" y="${f(ty)}" width="${f(cs)}" height="${f(cs)}" rx="${f(
          rxCell
        )}" ry="${f(rxCell)}" fill="${col}"/>`;
      }
      (isSpot ? accent : primary).push(el);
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

interface HexCellularDeps {
  rng: PRNG;
  noise: Noise2D;
  v: (p?: number) => boolean;
  vrng: PRNG;
  boxSize: number;
  density: number;
  roundness: number;
}

/** Pointy-top hexagon of circumradius rr; roundness cuts each corner into a curve. */
function hexCellPath(x: number, y: number, rr: number, roundness: number): string {
  const pts: Vec2[] = [];
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    pts.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr });
  }
  const t = clamp(roundness, 0, 1) * 0.5;
  if (t < 0.01) return polylineToD(pts, true);
  let d = '';
  for (let k = 0; k < 6; k++) {
    const p = pts[k];
    const prev = pts[(k + 5) % 6];
    const next = pts[(k + 1) % 6];
    const ax = p.x + (prev.x - p.x) * t;
    const ay = p.y + (prev.y - p.y) * t;
    const bx = p.x + (next.x - p.x) * t;
    const by = p.y + (next.y - p.y) * t;
    d += `${k === 0 ? 'M' : 'L'}${f(ax)} ${f(ay)}Q${f(p.x)} ${f(p.y)} ${f(bx)} ${f(by)}`;
  }
  return `${d}Z`;
}

/**
 * CELLULAR on a honeycomb. Cells sit on an axial hex lattice inside a hexagon of radius R.
 * Symmetry is exact: each cell samples the noise at the canonical member of its symmetry
 * orbit (integer lattice maths, no float folding). ROTATE is six-fold here, the lattice's own.
 */
function drawHexCellular(params: SigilParams, ctx: GeneratorContext, deps: HexCellularDeps): GeneratedLayers {
  const { cx, cy, strokeWidth: sw, colors } = ctx;
  const { rng, noise, v, vrng, boxSize, density, roundness } = deps;
  const primary: string[] = [];
  const accent: string[] = [];
  const R = Math.max(2, Math.min(9, Math.round(params.gridSize)));
  const offX = rng.range(-12, 12);
  const offY = rng.range(-12, 12);
  const thresh = lerp(0.74, 0.24, density);
  const freq = 2.4 * (v() ? vrng.range(0.6, 1.6) : 1);
  const SQ3 = Math.sqrt(3);
  const s = Math.min(boxSize / ((2 * R + 1) * SQ3), boxSize / (3 * R + 2));
  const half = boxSize * 0.5;

  type QR = [number, number];
  const mx = ([q, r]: QR): QR => [-q - r, r];
  const my = ([q, r]: QR): QR => [q + r, -r];
  const rot = ([q, r]: QR): QR => [-r, q + r];
  const orbit = (p: QR): QR[] => {
    if (params.symmetry === 'mirror-x') return [p, mx(p)];
    if (params.symmetry === 'quad') return [p, mx(p), my(p), mx(my(p))];
    if (params.symmetry === 'rotational') {
      const out: QR[] = [p];
      for (let k = 0; k < 5; k++) out.push(rot(out[out.length - 1]));
      return out;
    }
    return [p];
  };
  const canon = (p: QR): QR =>
    orbit(p).reduce((a, b) => (b[0] < a[0] || (b[0] === a[0] && b[1] < a[1]) ? b : a));
  const isOn = (q: number, r: number): boolean => {
    if (q === 0 && r === 0) return true; // the centre anchors every stamp
    const [cq, cr] = canon([q, r]);
    const nx = (SQ3 * (cq + cr / 2) * s) / half;
    const ny = (1.5 * cr * s) / half;
    const val = 0.5 + 0.5 * noise.fbm(nx * freq + offX, ny * freq + offY, 2) - Math.hypot(nx, ny) * 0.34;
    return val > thresh;
  };

  // with variety, whole rings turn into dots or small hexes, and the spot cells pick a pattern
  type HexShape = 'native' | 'dot' | 'small';
  const ringShape: HexShape[] = [];
  const shapeRings = v(0.8);
  for (let d = 0; d <= R; d++) {
    ringShape.push(shapeRings && vrng.next() < 0.5 ? vrng.pick(['dot', 'small'] as const) : 'native');
  }
  const spotRing = v(0.7) ? vrng.int(1, R) : -1;

  const outlineInset = params.treatment === 'outline' ? Math.max(sw * 1.5, boxSize * 0.011) * 1.6 : 0;
  const rr = Math.max(s * 0.2, s * (1 - clamp(params.gap, 0, 0.6) * 0.5) - outlineInset);

  for (let r = -R; r <= R; r++) {
    for (let q = -R; q <= R; q++) {
      if (Math.abs(q + r) > R) continue;
      if (!isOn(q, r)) continue;
      const ring = (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
      const x = cx + SQ3 * (q + r / 2) * s;
      const y = cy + 1.5 * r * s;
      const onAxis = q === 0 || r === 0 || q + r === 0;
      const isSpot =
        params.accentTiles && (spotRing >= 0 ? ring === spotRing && onAxis : onAxis && ring > 0 && ring % 3 === 0);
      const col = isSpot ? colors.spot : colors.ink;
      const shape = ringShape[ring] ?? 'native';
      const el =
        shape === 'dot'
          ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr * 0.8)}" fill="${col}"/>`
          : `<path d="${hexCellPath(x, y, shape === 'small' ? rr * 0.62 : rr, roundness)}" fill="${col}"/>`;
      (isSpot ? accent : primary).push(el);
    }
  }

  return {
    defs: [],
    grid: [],
    primary,
    accent,
    reticle: [],
    metaLabel: `CELLULAR HEX R${R} ${params.symmetry.toUpperCase()}`,
  };
}
