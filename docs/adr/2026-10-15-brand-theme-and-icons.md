# Brand Theme and Icons

## Status

Accepted. Superseded in part by [site Settings panel](./2026-12-18-site-settings-panel.md) for the placement, icon segments and code theme label of the theme pickers.

## Context

The site mirrors the official AWS reference documentation and must carry a
matching AWS identity in both light and dark mode while keeping every
default-theme feature working. VitePress offers three customization levels —
CSS variable overrides, slot injection, and a fully custom theme — and the
brand is built from the lightest two: variable overrides plus a few slot
components. Visual chrome must also stay within WCAG AA contrast, within the
site's size budget, and clear of brand marks the project has no license
to display.

## Decision

### Palette

Extend the default theme with CSS variable overrides only
(`docs/.vitepress/theme/index.ts` re-exports the default theme and imports
`custom.css`). The colors themselves, and the rule that keeps dark mode
readable, are recorded in [Cloudscape palette](./2026-11-20-cloudscape-palette.md).

### Logo and copyright

*Superseded for the asset and its color — see
[navbar logo and title](./2026-12-06-navbar-logo-and-title.md): the bar now
shows the two-color AWS logo through `themeConfig.logo`, from one supplied
file per color mode (`docs/public/aws-logo-light.svg` and
`docs/public/aws-logo-dark.svg`), with no dark-mode filter. The next paragraph
records the earlier gray asset.*

The navbar carries the AWS company logo, matching the reference documentation,
rather than a per-product CDK icon. `themeConfig.logo` uses the single
`/aws-logo-gray.svg` asset; its current decorative semantics are recorded in
[navbar title lockup](./2026-10-23-navbar-title-lockup.md). The logo and title
share one home link.
Only one asset is committed (`docs/public/aws-logo-gray.svg`, fill `#161d26`,
legible on light). `nav-controls.css` paints it white in dark mode with
`.dark .VPNavBarTitle .logo { filter: brightness(0) invert(1); }` —
`brightness(0)` flattens the gray mark to black first, so inverting yields true
white (a plain `invert(1)` on a dark fill gives a pale tan). A single asset is
deliberate: VitePress renders a `{ light, dark }` logo pair as two `<img>`
elements, hides one with `display: none`, and a cold load fetches both, paying
for an asset no reader sees. That shape is superseded: `test/e2e/logo.spec.ts` now asserts one file per
color mode and no filter, as [navbar logo and title](./2026-12-06-navbar-logo-and-title.md) records. The
logo is decorative inside
the named home link; its former `alt: "AWS"` rule is superseded by
[navbar title lockup](./2026-10-23-navbar-title-lockup.md).

The AWS company mark carries no public redistribution grant; the license for it
is owned, recorded here from the maintainer rather than inferred, because a
future contributor cannot re-derive it from the repository.

The footer carries the AWS reference-docs copyright wording with the year
computed at build time:
`© {year}, Amazon Web Services, Inc. or its affiliates. All rights reserved.`
An annual rebuild keeps it current without a source change. Footer structure is
covered by [navbar, footer, and layout](./2026-10-15-navbar-footer-and-layout.md).

### No third-party brand marks in the chrome

No mark belonging to someone else appears in the site chrome. The language
selector shows each language by name — TypeScript, Python, Java, C#, Go — from
`LANGUAGE_LABELS` in `languages-core.ts`; below 1100px the bar shortens
TypeScript to its `LANGUAGE_SHORT_LABELS` text, `TS`. No badge or glyph is drawn.
`devicon` and `simple-icons` are not dependencies. The framework GitHub link
(targeting `aws/aws-cdk`, the library a reference reader wants) is the first
text entry in the footer's community row, not a navbar `socialLinks` icon.
`nav-controls.test.ts` asserts the absence directly — no theme file names
either package and neither is a dependency — so a future change reaching for a
brand mark fails the suite. This covers chrome only; page-content glyphs
(below) are owned by no brand and are unaffected.

- Rejected: rendering a trademarked logomark cleanly via import settles
  attribution and theming, not permission; a logomark is a trademark whatever
  the rendering mechanism, and that exposure is not worth taking on for chrome.

### Site and code-block theme controls

A custom `ThemePicker.vue` provides two tri-state segmented controls, replacing
VitePress's built-in two-state switch (hidden via `theme-picker.css`). On
desktop the pickers live behind a gear-icon Settings dropdown (`SettingsMenu`);
on mobile they render in the hamburger nav screen. *Superseded — see [site Settings panel](./2026-12-18-site-settings-panel.md): the gear opens the Settings panel at every width (a bottom sheet below 960px), each choice is a radiogroup of text segments, and the code theme's middle value reads "Same as site".*

- **Site theme** (Light / Device / Dark). `appearance` keeps the default
  behavior for fresh visitors and sets only `disableTransition: false`, so
  VitePress's startup apply does not add a global transition-off stylesheet.
  The value is a plain options object, so the client site data stays JSON and
  needs no string evaluation. The picker runs
  its own VueUse `useColorMode` on the same storage key
  `vitepress-theme-appearance` with the same mode-to-class mapping VitePress
  uses, so the two cannot diverge; `'auto'` ("Device") means follow
  `prefers-color-scheme`, identical to having no stored preference. The key is
  mirrored from VitePress client source (not publicly re-exported) and a test
  asserts the mirror matches the installed VitePress so an upstream rename fails
  the build.
- **Code theme** (Light / Default / Dark). Code fences are highlighted at build
  time with Shiki dual themes, so both palettes already ride every token as
  `--shiki-light` / `--shiki-dark`; an independent code theme is CSS-only, with
  no second Shiki pass and no extra page weight. State is tri-state in
  localStorage `cdk-docs-code-theme` (`code-theme.ts`). In the `'auto'`
  ("Default") state the attribute is removed entirely and the stock
  `.dark`-keyed rules drive the blocks, so following the site theme is
  structural and cannot drift. An explicit Light/Dark sets
  `data-code-theme="light|dark"` on `<html>`; `code-theme.css` re-keys both the
  token colors (`pre.vp-code span`) and the `--vp-code-*` chrome vars off that
  attribute (specificity 0,1,1 out-specifies `:root`/`.dark`, no `!important`),
  so a light code block on a dark page sits on a light surface. Inline `code`
  spans in prose keep following the site theme. A pre-hydration inline script in
  `config.mts` re-applies a stored decoupled choice before first paint, so a
  reload never flashes the wrong colors.

Both groups pin `height: 40px; box-sizing: border-box` to align with the search
trigger and the Settings gear from 960px up; below 960px the tracks in the
Settings dropdown (768–959px) and the hamburger menu (below 768px) grow with
their 44px segments (see
[navbar, footer, and layout](./2026-10-15-navbar-footer-and-layout.md)).
*Later: the hamburger menu's segments are 32px; see [phone tap height](./2026-12-14-phone-tap-height.md).* *Later still: the menu holds no picker, and the Settings sheet's segments are 44px; see [site Settings panel](./2026-12-18-site-settings-panel.md).* The
e2e suite asserts both tri-states cycle,
Default follows the site theme including Device, decoupled rendering both ways,
and persistence across reloads.

- Rejected: `force-dark`/`force-auto` (removes user override); writing
  localStorage directly (invisible to VitePress's reactive instance in-tab);
  re-highlighting per code theme (highlighting is ~35% of shard build time and
  the dual-theme vars already carry both palettes); a class-based code switch
  (an attribute with explicit values is self-documenting and cannot collide
  with VitePress class usage).

### Home page feature icons

The four home-page feature cards use `lucide-static` glyphs — `book-open`,
`compass`, `bot`, `blocks` — each chosen to carry the card's meaning. These are
generic concept icons owned by no brand, distinct from the chrome marks above.
`docs/index.md` names each as a `lucide:<name>` token in `features[].icon`
frontmatter, and a `transformPageData` hook in `config.mts`
(`resolveLucideIcon` in `feature-icons.ts`) resolves the token at build time to
the library's own `<svg>` element from its icon file, root attributes and
shapes as shipped, adding only `aria-hidden="true"`. The site does not build
its own wrapper. Site styling (size, brand tint, a lighter decorative stroke)
lives in CSS, which overrides lucide's presentation attributes, and the
glyph paints with lucide's `currentColor`. The rendered value must be inline
markup because VitePress reads `features[].icon` from frontmatter (which cannot
`import`); the icon must be a plain string, not `{ svg }`, since VitePress
routes an object icon to `VPImage`, which renders an empty slot. An unknown
token or missing source file throws and fails the build. The tint rule lives in
`home-features.css` (not `custom.css`, which holds variable blocks only): one
`color: var(--vp-c-brand-1)` tints all four in both
palettes. `test/landing-page.test.ts` pins each card's token to its glyph.
Adding a card is one token plus one pin entry. The glyphs come from the
library as it ships them, with no copied geometry in the repo, so a library
release that redraws a glyph in use is accepted as shipped. A minor or patch
release can bring a redraw through the auto-approved scheduled upgrade without
visual review.

- Rejected: a Vue component importing `?raw` (gives up native `VPFeatures`
  layout); `<img>` from generated `docs/public/` SVGs (cannot inherit
  `currentColor`, needs light/dark pairs and extra requests against the
  Lighthouse budget); the package's JS string exports (the same markup, but
  keyed by a PascalCase name the token would have to be mapped to).

### Monochrome UI glyphs as CSS masks

Monochrome stroke glyphs in the chrome (theme, code, link, settings, clear,
locate, back-to-top, density, API, favorites, Services, Framework and Packages controls, the
Favorites reorder arrows and drag grip, the Favorites remove, add-group, check, back and submenu marks, the Copy
Markdown menu caret and new-tab arrow, the Filter settings button, the navigation filter's search icon, and the
sidebar disclosure caret) render as
CSS `mask-image`, not inline SVG. An empty `aria-hidden` span
with class `.glyph .glyph-<name>` carries the mask; `background-color:
currentColor` paints it, so each glyph follows the theme. The disclosure caret
does not use the span: it is a `::before` mask declared in `glyphs.css` on the
empty caret element, with or without the Explorer preview. The Filter
settings check mark is another pseudo-element mask, declared with its checkbox
in `filter-settings.css`.
`glyphs.css` declares
one `url()` per glyph, naming the `lucide-static` icon by package path
(`url("lucide-static/icons/<name>.svg")`). The repository draws no glyph of
its own: every chrome glyph, like every home page icon, is a library icon. Vite
resolves each `url()` at build time and
inlines the small file as a data URI into the single hashed stylesheet, fetched
once with the CSS instead of riding inline on every one of the tens of
thousands of pages, so there is no runtime fetch and no copied library
geometry. As with the home page icons, a library release that redraws a glyph
in use is accepted as shipped. A mask uses the image's alpha
only, so a glyph needing more than one color, or a filled shape the icon only
outlines, cannot be a mask and returns to inline SVG. The page's favorite star
is that case: `FavoriteStar.vue` imports lucide's own `star.svg` as raw markup
and renders it inline, and the starred state fills it with `currentColor` in
CSS. The star renders only after hydration, so it adds no markup to the served
pages. The landing-page Lucide icons (page content) and VitePress's own
search-button glyph stay inline.

The site ships no source maps. The theme bundle has no debugging audience and a
map roughly triples the JavaScript bytes against the Pages size ceiling.
Lighthouse's `valid-source-maps` audit is red by this decision; it is a
best-practices audit and the gate runs `--only-categories=performance`, so it
cannot affect the gate.

## Consequences

- Every default-theme feature keeps working — no components are forked — and
  deeper personality changes extend this same theme entry, the supported path.
- Chrome brands the site by company, matching the reference docs it mirrors;
  the home-link naming rule is superseded by
  [navbar title lockup](./2026-10-23-navbar-title-lockup.md).
- One ~4 KB logo SVG is committed under the theme and fetched once per cold
  load. *Superseded for the file — it is now two two-color files, one per
  color mode, about 2.5 KB each, both fetched on a cold load; see
  [navbar logo and title](./2026-12-06-navbar-logo-and-title.md).*
- Removing inline chrome `<svg>` cuts a construct page from 16 inline SVG to 1
  and the home page from 19 to 5 (the Lucide icons plus VitePress's search
  glyph); the shared stylesheet grows once and is cached across every page.
  *The navbar logo adds one inline `<svg>` element to every page. It holds
  only a reference to the cached logo file; see
  [navbar logo and title](./2026-12-06-navbar-logo-and-title.md).*
- The decoupled code-chrome values in `code-theme.css` mirror the surface stacks
  in `custom.css` and VitePress's `vars.css` and must be kept in sync if those
  change; each value is annotated with its source.
- The AWS logo's licensing basis rests on a maintainer-recorded grant rather
  than a self-evident redistribution license, which is why it is written down.
