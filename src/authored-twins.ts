/**
 * The agent-oriented Markdown twin of a hand-written page, which is what Copy Markdown copies. Docgen writes a
 * generated page's twin and names it in that page's frontmatter. A hand-written page is not written by docgen, so
 * the rule here says which pages have a twin and where it is served: every hand-written page with the page frame,
 * at the page's route with `.md` for `.html`. The site config reads the rule to set each page's `agentMarkdown`
 * key, and docgen reads it to write each twin, so a page added later has Copy Markdown without saying so.
 * Browser-safe by design: constants and pure helpers only, no node imports.
 */
import { hasPageFrame } from './page-frame.js';

/** Hand-written sources served at a different route than their file path, both relative to `docs/`. */
export const AUTHORED_PAGE_REWRITES: Record<string, string> = {
  // The authored construct-library overview keeps its historical address inside the generated /v2/docs/ tree.
  'aws-construct-library.md': 'v2/docs/aws-construct-library.md',
};

/**
 * Directories under `docs/` that hold no hand-written page: the generated reference, the decision records, the
 * proof pages (served by the fixture build only), the site's own code and its static assets.
 */
export const AUTHORED_SKIP_DIRS: readonly string[] = ['v2', 'adr', 'spike', 'public', '.vitepress', 'node_modules'];

/** Whether a path under `docs/` is the source of a hand-written page. */
export function isAuthoredSource(source: string): boolean {
  return source.endsWith('.md') && !AUTHORED_SKIP_DIRS.some((dir) => source.startsWith(`${dir}/`));
}

/** The path a hand-written source is served at, relative to `docs/`: its rewrite, or its own path. */
export function authoredPagePath(source: string): string {
  return AUTHORED_PAGE_REWRITES[source] ?? source;
}

/**
 * The twin of a served page, or undefined when the page has none. `page` is the path VitePress reports for the page
 * (after rewrites), relative to `docs/`. A generated page is not answered here: docgen names its twin itself.
 */
export function authoredTwinFor(page: string, frontmatter: { readonly layout?: unknown } = {}): string | undefined {
  const authored = Object.values(AUTHORED_PAGE_REWRITES).includes(page)
    || (isAuthoredSource(page) && !(page in AUTHORED_PAGE_REWRITES));
  return authored && hasPageFrame({ layout: frontmatter.layout }) ? `/${page}` : undefined;
}
