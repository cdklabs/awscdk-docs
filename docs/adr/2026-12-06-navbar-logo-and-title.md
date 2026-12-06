# Navbar Logo And Title

## Status

Accepted. Supersedes the label, short-label and logo rules in
[navbar title lockup](./2026-10-23-navbar-title-lockup.md), the single gray
asset and its dark-mode filter in
[brand theme and icons](./2026-10-15-brand-theme-and-icons.md#logo-and-copyright),
and sets the color of the line described in
[navbar, footer, and layout](./2026-10-15-navbar-footer-and-layout.md#one-navbar-divider-and-a-steady-title-color).

## Context

The top bar showed a gray one-color AWS logo, 40 x 24px, beside the title
"AWS CDK Reference". Readers come from the AWS CDK Developer Guide, which shows
the two-color AWS logo (dark wordmark, orange smile) at 58 x 35px, and
aws.amazon.com/cdk shows the same logo in its header. Our bar looked like a
different site.

The title repeated "AWS", which the logo already says, and it needed a second,
shorter label to fit phone widths. The line under the bar used the stock gutter
color, which is faint in light mode and black in dark mode, while the guide
draws a visible border.

## Decision

- **The logo.** The bar shows the two-color AWS logo in a 57 x 35px box: the
  guide's 35px height, and the width the logo's own 477.88 : 295.80 ratio
  gives, 56.5px, rounded up. The guide's own box is 58px wide; this bar does not
  copy that pixel. The logo's source
  is the inline SVG in the header of aws.amazon.com/cdk, stored as
  `docs/.vitepress/theme/aws-logo.svg`. The file holds the logo as served; only
  the `viewBox` attribute name is written in XML case, so the file is also a
  valid SVG on its own.
- **Trademark.** The logo is an AWS trademark. It is used and stored here with
  the approval of the project maintainer, recorded because a later contributor
  cannot re-derive it from the repository. Under the AWS Trademark Guidelines
  its shapes, proportions and smile color are not altered: it is never redrawn,
  traced, stretched or recolored.
- **One source, inline.** `NavSiteTitle.vue` imports the file as text and
  renders it inline. The wordmark's fill is `currentColor`, and CSS sets the
  logo's `color` to `#161d26` in light mode and `#ffffff` in dark mode. The
  smile keeps the file's `#FF6200` in both. There is no second file, no image
  request and no CSS filter. `themeConfig.logo` is unset and the gray file is
  removed.
- **Decorative, and named once.** The logo is hidden from assistive technology
  inside the named home link. The link's hidden name is "AWS CDK Reference":
  it says the logo's word once, so the name contains the text a reader sees
  when the logo stands alone, and a voice command that reads the logo finds the
  link (WCAG 2.5.3, Label in Name).
- **Clear space.** The title starts 16px after the logo, and no other part of
  the row is nearer than 16px. The 64px bar centers the 35px logo: 14px above
  and 15px below, because the home link keeps its 1px bottom border.
- **The title.** The title is "CDK Reference". `SITE_TITLE` is its one source:
  it is the painted label, the suffix of every document title and the first
  line of `llms.txt`, and the link's accessible name is "AWS" followed by it.
  The label is 16px, weight 600, in `--vp-c-text-1`. There is no short form.
- **Widths.** The label shows from 960px upward and from 390px to 767px. The
  logo stands alone at 768-959px, where the desktop controls need the row, and
  below 390px. The accessible name stays in the DOM at every width.
- **The 390-429px row.** With the label, the row needs 411px while the search
  keeps the 32px left padding its plugin gives it. In this band the search
  drops that padding, so the row fits from 390px. Rejected: showing the label
  only from 412px, which would leave common 390px phones without a title.
- **The line under the bar.** `.VPNavBar` sets `--vp-c-gutter` to
  `--vp-c-divider`, which is `#c6c6cd` in light mode and `#424650` in dark
  mode, the guide's border colors. The stock rules that decide where the line
  is drawn read that token, so they stay as they are. The bar stays 64px high
  and the line 1px.
- **Not a library icon.** Chrome glyphs come from `lucide-static`, which has
  no AWS logo, and a trademark must be the supplied file. This one SVG is the
  exception.
- **Unchanged.** The JSON-LD site name and the landing page hero keep
  "AWS CDK API Reference". The steady title color, the 44px mobile target and
  the focus outline from the earlier title decision still apply.

## Consequences

- The bar carries the same logo as the guide and the product page, at the
  guide's height, in both color modes.
- The home link is named "AWS CDK Reference" at every width, as it was before
  this decision. Document titles end with "| CDK Reference", and `llms.txt`
  starts with `# CDK Reference`.
- The logo is 17px wider than the gray one. Phones below 390px show the logo
  without the title; browser tests hold the row at 414, 390, 375 and 320px.
- The logo's markup, 6,338 bytes before compression, is part of every page's
  HTML. It is no longer one image request that the browser caches. Measured in
  CI on the full site of 30,093 pages, the deploy zip that
  `scripts/package-site.sh` writes, read as the size of the artifact the
  build uploads, grew from 709,579,009 B on `main` to
  790,425,489 B with the inline logo: +80,846,480 B, +11.4 percent, about
  2.7 KB a page after deflate. The gate's own line reads 676 MB before and
  753 MB after, against its 900 MB limit. Raw HTML grows by about 6.4 KB a
  page, about 190 MB in all; that figure is computed from the page count, not
  measured. The zip growth is above the 5 percent line that
  [API reference pages](./2026-10-15-api-reference-pages.md) sets for its own
  per-page rows, so it is a known cost of this decision and the first thing
  to revisit if the zip nears its limit.
- Considered and not taken: one cached logo file that each page references
  through an SVG `<use href>`. It also keeps one file and no filter, and costs
  about a hundred bytes a page, but it brings back one image request and the
  logo paints only after that file loads.
- The two wordmark colors are fixed values, not theme tokens. They assume the
  bar's current backgrounds, `#ffffff` and `#161d26`, and need a second look if
  those change.
- A newer logo from AWS is one file replaced. Its `currentColor` wordmark and
  the 57 x 35px box are what the CSS and the tests rely on.
