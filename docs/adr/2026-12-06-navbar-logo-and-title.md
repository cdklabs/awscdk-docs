# Navbar Logo And Title

## Status

Accepted, and superseded in part by [site Settings panel](./2026-12-18-site-settings-panel.md) for the label's width rule below 768px.
Supersedes the label, short-label and logo rules in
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

The title painted in the bar repeated "AWS", which the logo already says, and
it needed a second, shorter label to fit phone widths. The line under the bar used the stock gutter
color, which is faint in light mode and black in dark mode, while the guide
draws a visible border.

## Decision

- **The logo.** The bar shows the two-color AWS logo in a 57 x 35px box: the
  guide's 35px height, and the width the logo's own 477.88 : 295.80 ratio
  gives, 56.5px, rounded up. The guide's own box is 58px wide; this bar does not
  copy that pixel. The logo's source
  is the inline SVG in the header of aws.amazon.com/cdk, stored as
  `docs/public/aws-logo.svg`. The file holds the logo as served, with two
  additions to its root element and none to its shapes: the `viewBox`
  attribute name is written in XML case, so the file is a valid SVG on its
  own, and the root has the id `aws-logo`, so a page can reference it.
  (Amended 2026-12-07: the source is now the two official files the
  maintainer supplied, `AWS_Logo_Primary_RGB_2c_Black` and
  `AWS_Logo_Primary_RGB_2c_White`, stored byte for byte as
  `docs/public/aws-logo-light.svg` and `docs/public/aws-logo-dark.svg`. Each
  is 400 x 250 and holds the logo with its own clear space and no background.
  The image is drawn at 88 x 55px, where the logo's shapes are 56.3 x 35px:
  still the guide's height. See "Two files through `themeConfig.logo`"
  below.)
- **Trademark.** The logo is an AWS trademark. It is used and stored here with
  the approval of the project maintainer, recorded because a later contributor
  cannot re-derive it from the repository. Under the AWS Trademark Guidelines
  its shapes, proportions and smile color are not altered: it is never redrawn,
  traced, stretched or recolored.
- **One source, referenced.** `NavSiteTitle.vue` draws a small `<svg>` whose
  `<use>` element references the file. The wordmark's fill is `currentColor`,
  which a referenced file inherits from the page, and CSS sets the logo's
  `color` to `#161d26` in light mode and `#ffffff` in dark mode. The smile
  keeps the file's `#FF6200` in both. There is no second file and no CSS
  filter; the browser fetches the one file once and caches it.
  `themeConfig.logo` is unset and the gray file is removed.
  (Amended 2026-12-07: superseded by the next point. The referenced file,
  `site-logo.ts` and the `<svg><use>` markup are removed.)
- **Two files through `themeConfig.logo`.** (Added 2026-12-07.)
  `themeConfig.logo` names a light-mode and a dark-mode file. VitePress
  renders one `<img>` for each, shows the one for the color mode, and adds the
  site base to both paths. The one-file version needed code of this theme for
  that: a helper that built the reference and added the base, and a unit test
  for it, because the browser tests serve the site at the domain root and
  cannot see a missing base. A review asked for a further check on the
  deployed build. With the stock option there is no reference of this theme
  to check. Each file carries its own wordmark color, black and white, so
  nothing in the page sets a color and there is still no CSS filter. The
  files are stored as supplied. The cost is two files to replace together
  when AWS changes the logo, and two requests on a cold load.
- **Size and place with the files' clear space.** (Added 2026-12-07.) At
  88 x 55px the files' clear space is 15.8px left of the logo and 15.9px
  right of it. The image's margins take that back (`-15.75px` left, `0.25px`
  right), so the logo starts where the home link starts and the label follows
  16px after it, as before. Where the logo stands alone the right margin is
  `-15.75px`, and at 768-959px it is `-3.75px`, which leaves the 12px of the
  clear-space point below. The logo's shapes are 0.2px narrower than the
  earlier file's at the same height; the official files' ratio decides.
- **Forced colors.** (Added 2026-12-07.) Forced colors paints the bar in the
  system canvas color whatever the site's color mode is, and it does not
  repaint an image. So in forced colors the file follows the canvas, not the
  site's mode: the dark-mode file on a dark canvas and the light-mode file on
  a light one (`prefers-color-scheme` reports the canvas there). The earlier
  wordmark took the system text color through `currentColor`; an image
  cannot, and this keeps it readable.
- **Not inline.** The logo was first rendered inline in every page, which
  needs no request. That was rejected on measurement; the figures are under
  Consequences.
- **Decorative, and named once.** The logo is hidden from assistive technology
  inside the named home link. The link's hidden name is "AWS CDK Reference":
  it says the logo's word once, so the name contains the text a reader sees
  when the logo stands alone, and a voice command that reads the logo finds the
  link (WCAG 2.5.3, Label in Name). (Amended 2026-12-07: the logo is now an
  image with an empty `alt`, which hides it the same way. `themeConfig.logo`
  sets no `alt`, and VitePress then writes an empty one.)
- **Clear space.** The title starts 16px after the logo, and no other part of
  the row is nearer than 16px. At 768-959px the language tabs follow the logo
  directly, 4px after the title lane, so the logo keeps a 12px margin there
  and the nav links give up 2px of side padding each to pay for it. The 64px
  bar centers the 35px logo: 14px above and 15px below, because the home link
  keeps its 1px bottom border.
- **The title.** The site's title stays "AWS CDK Reference". `SITE_TITLE` is
  its one source: the suffix of every document title, the first line of
  `llms.txt` and the home link's accessible name. Only the label painted in
  the bar is shorter: "CDK Reference", written in `NavSiteTitle.vue`, because
  the logo beside it already says "AWS". A browser tab, a bookmark, a search
  result and an agent reading `llms.txt` show no logo, so there the title
  keeps the word. The label is 16px, weight 600, in `--vp-c-text-1`. There is
  no short form.
- **Widths.** The label shows from 960px upward and from 390px to 767px. The
  logo stands alone at 768-959px, where the desktop controls need the row, and
  below 390px. The accessible name stays in the DOM at every width.
  *Superseded below 768px — see [site Settings panel](./2026-12-18-site-settings-panel.md): with the gear in the phone bar the label shows from 460px, and the logo stands alone below 460px.*
- **The 390-429px row.** With the label, the row needs 411px while the search
  keeps the 32px left padding its plugin gives it. In this band the search
  drops that padding, so the row fits from 390px. Rejected: showing the label
  only from 412px, which would leave common 390px phones without a title.
  *Superseded — see [site Settings panel](./2026-12-18-site-settings-panel.md): the search drops that padding at every width below 768px, and the label shows from 460px.*
- **The line under the bar.** `.VPNavBar` sets `--vp-c-gutter` to
  `--vp-c-divider`, which is `#c6c6cd` in light mode and `#424650` in dark
  mode, the guide's border colors. The stock rules that decide where the line
  is drawn read that token, so they stay as they are. The bar stays 64px high
  and the line 1px.
- **Not a library icon.** Chrome glyphs come from `lucide-static`, which has
  no AWS logo, and a trademark must be the supplied file. This one SVG is the
  exception. (Amended 2026-12-07: the two supplied SVGs are the exception.)
- **Unchanged.** The JSON-LD site name and the landing page hero keep
  "AWS CDK API Reference". (Amended 2026-12-07: the landing page hero now reads
  "AWS Cloud Development Kit" over "API Reference"; the JSON-LD site name is
  unchanged.) The steady title color, the 44px mobile target and
  the focus outline from the earlier title decision still apply.

## Consequences

- The bar carries the same logo as the guide and the product page, at the
  guide's height, in both color modes.
- The home link is named "AWS CDK Reference" at every width, as it was before
  this decision. Document titles still end with "| AWS CDK Reference", and
  `llms.txt` still starts with `# AWS CDK Reference`; only the label painted
  in the bar reads "CDK Reference".
- The logo is 17px wider than the gray one. Phones below 390px show the logo
  without the title; browser tests hold the row at 414, 390, 375 and 320px,
  and check at 959 and 768px that the home link does not crop the logo.
  (Amended 2026-12-07: the logo's shapes are 16px wider than the gray one,
  56.3px against 40px.) *Superseded — see [site Settings panel](./2026-12-18-site-settings-panel.md): phones below 460px show the
  logo without the title, and the browser tests hold the row at 767, 460, 459,
  414, 375, 360 and 320px.*
- Each page's HTML carries 190 bytes for the logo: the whole
  `span.nav-site-logo` with its `<svg>` and `<use>`, counted in the home page
  of the browser-test fixture build at `bcf5450`, whose base is `/`. A
  deployed page carries 8 bytes more, for the `/cdk/api/` base in the
  reference. That is the gross markup, not the change against the gray logo's
  `<img>`. The 6,352-byte file is one request on a cold load, as the gray logo
  was, and the logo paints when that file has arrived. (Amended 2026-12-07:
  with `themeConfig.logo` each page carries two `<img>` elements, 154 bytes
  together in the home page of the browser-test fixture build at `aef3673`,
  whose base is `/`, 170 with the markers Vue writes between them. A deployed
  page carries 16 bytes more, 8 for the `/cdk/api/` base in each `src`,
  counted in the same page of a fixture build with that base. So a deployed
  page carries 170 bytes for the logo where the earlier markup carried 198.
  The two files are 2,533 and 2,587 bytes,
  5,120 together. A browser requests both on a cold load, also the one the
  color mode hides.)
- Why the logo is not inline. The first version of this change put the file's
  6,338 bytes into every page's HTML. The `build-docs` workflow builds the
  full site of 30,093 pages and `scripts/package-site.sh` zips it; the sizes
  below are those of the `docs-site` artifact each run uploaded.

  | build | workflow run | deploy zip | gate line |
  |---|---|---|---|
  | `main` at `25e5eb9` | 47579313686 | 709,579,009 B | 676 MB of 900 MB |
  | inline logo at `9e69ced` | 47660289358 | 790,425,489 B | 753 MB of 900 MB |
  | referenced logo at `bcf5450` | 47665938809 | 710,041,527 B | 677 MB of 900 MB |

  Inline was +80,846,480 B against `main`, +11.4 percent, about 2.7 KB a page
  after deflate. For comparison only: that is more than twice the 5 percent
  growth of the deployed zip at which the
  [API reference pages](./2026-10-15-api-reference-pages.md) decision
  reconsiders its relation rows. No decision sets a general budget for
  per-page markup; the measured growth and the 900 MB limit of the deploy zip
  are what decided this. The referenced logo is +462,518 B against `main`, +0.07 percent,
  about 15 bytes a page after deflate. The `bcf5450` build also holds the
  other changes of this decision, so the figure is their sum.
- The two wordmark colors are fixed values, not theme tokens. They assume the
  bar's current backgrounds, `#ffffff` and `#161d26`, and need a second look if
  those change. (Amended 2026-12-07: the colors are now the files' own, black
  in the light-mode file and white in the dark-mode file. The light-mode
  wordmark was `#161d26` before. The same second look applies.)
- A newer logo from AWS is one file replaced. Its `currentColor` wordmark,
  the id on its root and the 57 x 35px box are what the component, the CSS and
  the tests rely on. The file name carries no content hash, so a browser may
  show the earlier file until its cached copy expires. (Amended 2026-12-07: a
  newer logo is two files replaced together. The CSS relies on the 400 x 250
  box and on where the shapes sit in it: the image size and its margins come
  from those. A browser test measures the shapes in the served file, so a
  file with other clear space fails it. The cache note still holds.)
- The site base on the logo's path is VitePress's to add. This theme has no
  logo reference of its own, and no test or deploy check for one.
- In forced colors the logo follows the system canvas, not the site's color
  mode. On a canvas that is neither clearly light nor dark the browser still
  reports one of the two, and the file for that one shows.
