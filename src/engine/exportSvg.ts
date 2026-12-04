import { embedBenchFontCss } from 'brutalbench/fonts';

/**
 * Returns the SVG with every font it uses inlined as a <style> block, so labels keep
 * IBM Plex Mono when the file is opened elsewhere or rasterized through an <img>
 * (which can't reach the page's web fonts). SVGs without text pass through unchanged.
 */
export async function embedFontsInSvg(svg: string): Promise<string> {
  const families = new Set<string>();
  for (const m of svg.matchAll(/font-family="([^"]+)"/g)) {
    families.add(m[1].replace(/&apos;|&#39;/g, "'"));
  }
  if (families.size === 0) return svg;

  const text = [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join('');
  let css = '';
  try {
    css = await embedBenchFontCss([...families], { text: text || undefined });
  } catch {
    return svg;
  }
  if (!css) return svg;

  const style = `<style>${css.replace(/]]>/g, ']]&gt;')}</style>`;
  return svg.includes('<defs>')
    ? svg.replace('<defs>', `<defs>\n    ${style}`)
    : svg.replace(/(<svg\b[^>]*>)/, `$1\n  <defs>${style}</defs>`);
}
