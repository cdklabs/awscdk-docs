/**
 * The page frame: the header row under a page's title (chips where the page has them, Copy Markdown and the
 * favorite star), the divider under it and the Focus mode switch. One rule decides which pages have it, shared by
 * docgen (which writes the row of a generated page), the site config (which writes the row of every other page)
 * and the theme (which draws the controls). Browser-safe by design: constants and pure string helpers only, no node
 * imports, no environment reads.
 */

/** What the frame rule reads of a page: its `layout` frontmatter key and whether it is the not-found page. */
export interface PageFrameInput {
  readonly layout?: unknown;
  readonly isNotFound?: boolean;
}

/**
 * Whether a page has the frame. Every page in the doc layout has it, and that is the layout of a page that names
 * none, so a page added later has the frame without saying so in its frontmatter. The homepage (layout `home`) and
 * the not-found page are outside it. So is a page that opts into another layout (`page`, `false`): the frame's
 * controls render in slots only the doc layout has, so such a page could show the row but nothing in it, and a
 * reader arriving there in focus mode would have no switch to leave it.
 */
export function hasPageFrame(page: PageFrameInput): boolean {
  return page.isNotFound !== true && (page.layout ?? 'doc') === 'doc';
}

/** Opening tag of the block under the title: the header row, an optional note, and the divider as its bottom edge. */
export const PAGE_HEADER_OPEN = '<div class="type-header">';

/**
 * The header row: the page's chips on the left, then the two empty mount points the theme moves Copy Markdown and
 * the favorite star into. The row is left out of the search index, since its text describes the page's controls.
 */
export function pageHeaderRow(chips: readonly string[] = []): string {
  return `<div class="type-header-row" data-pagefind-ignore>${chips.join(' ')}<span class="type-header-gap"></span>`
    + '<span class="type-actions"><span class="type-action-copy"></span><span class="type-action-fav"></span>'
    + '</span></div>';
}

/** The whole block of a page with no chips and no note, as one HTML string. */
export function pageHeaderBlock(): string {
  return [PAGE_HEADER_OPEN, pageHeaderRow(), '</div>'].join('\n');
}
