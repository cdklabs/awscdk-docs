// The header row of every page docgen does not write. Docgen puts the row under the title of a type page or an
// overview, with that page's chips. This markdown-it rule puts the same block, without chips, under the title of
// every other page that has the page frame, so the row is in the served HTML and the theme's controls move into it
// without the page shifting. A page that already has the block keeps its own.
//
// Its own module, like `heading-label`, so a unit test can render a page through it directly.
import type { MarkdownRenderer } from "vitepress";
import { hasPageFrame, PAGE_HEADER_OPEN, pageHeaderBlock } from "../../src/page-frame";

/** Tokens of a top-level heading: its open tag, its inline content and its close tag. */
const HEADING_TOKENS = 3;

/** Register the rule. It reads the page's frontmatter from the render environment, as VitePress fills it. */
export function pageFrameRule(md: MarkdownRenderer): void {
  md.core.ruler.push("page_frame_header", (state) => {
    // An inline parse is a fragment, not a page: VitePress parses a frontmatter `title` this way and reads the
    // first token back, so a block put in front of it would empty the page's title.
    if (state.inlineMode) {
      return;
    }
    const frontmatter: Record<string, unknown> = state.env?.frontmatter ?? {};
    if (!hasPageFrame({ layout: frontmatter.layout })) {
      return;
    }
    const tokens = state.tokens;
    const title = tokens.findIndex((token) => token.type === "heading_open" && token.tag === "h1" && token.level === 0);
    // A page without a title still gets the row, at its top, so the controls always have a place.
    const at = title === -1 ? 0 : title + HEADING_TOKENS;
    const next = tokens[at];
    if (title !== -1 && next?.type === "html_block" && next.content.startsWith(PAGE_HEADER_OPEN)) {
      return;
    }
    const block = new state.Token("html_block", "", 0);
    block.content = `${pageHeaderBlock()}\n`;
    block.block = true;
    tokens.splice(at, 0, block);
  });
}
