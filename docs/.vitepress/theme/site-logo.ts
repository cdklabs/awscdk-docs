// The navbar logo is one file in `docs/public`, which VitePress serves from the site root: under the site base,
// which is `/` in a local build and the hosted sub-path when deployed. A page draws the logo by referencing the
// file's root element, so the reference carries the base and the element's id.
import { withBase } from "vitepress";

/** The logo file as `docs/public` holds it, site-root-relative. */
export const SITE_LOGO_FILE = "/aws-logo.svg";

/** The id of the file's root `<svg>` element, the target an SVG `<use>` needs. */
export const SITE_LOGO_ID = "aws-logo";

/** Base-prefixed reference to the logo for an SVG `<use href>`. */
export function siteLogoHref(): string {
  return `${withBase(SITE_LOGO_FILE)}#${SITE_LOGO_ID}`;
}
