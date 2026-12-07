import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Resolves the home page's `lucide:<name>` feature icon tokens into inline SVG strings at build time.
// The resolved value must stay a STRING: VPFeature routes an object icon to VPImage, which wants `src`,
// and only a string reaches the `v-html` branch that inlines markup.
const LUCIDE_ICON_DIR = resolve(import.meta.dirname, "../../node_modules/lucide-static/icons");
const cache = new Map<string, string>();

/**
 * Resolves a `lucide:<name>` token to lucide-static's own `<svg>`, hidden from assistive tech.
 * Throws on an unknown token.
 */
export function resolveLucideIcon(token: string): string {
  const cached = cache.get(token);
  if (cached) {
    return cached;
  }
  const name = token.slice("lucide:".length);
  if (!/^[a-z0-9-]+$/.test(name)) {
    throw new Error(`Malformed home page feature icon token "${token}"`);
  }
  let src: string;
  try {
    src = readFileSync(resolve(LUCIDE_ICON_DIR, `${name}.svg`), "utf-8");
  } catch (e) {
    throw new Error(`Unknown home page feature icon "${token}": lucide-static ships no ${name}.svg`);
  }
  // The element as shipped, without the file's license comment; the card text names the feature.
  const start = src.indexOf("<svg");
  const end = src.lastIndexOf("</svg>");
  if (start < 0 || end < start) {
    throw new Error(`Home page feature icon "${token}" is not an SVG document`);
  }
  const svg = `<svg aria-hidden="true"${src.slice(start + "<svg".length, end + "</svg>".length)}`;
  cache.set(token, svg);
  return svg;
}
