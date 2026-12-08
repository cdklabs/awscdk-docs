/**
 * The hand-written pages that have an agent-oriented Markdown twin, which is what Copy Markdown copies. Docgen writes
 * a generated page's twin and names it in that page's frontmatter; a hand-written page is not written by docgen, so
 * this table is the one place that says which pages have a twin and where it is served. The site config reads it to
 * set each page's `agentMarkdown` key, and docgen reads it to write each twin. Browser-safe by design: constants and
 * pure helpers only, no node imports.
 */

/** One hand-written page and its twin. */
export interface AuthoredTwin {
  /** The page's path under `docs/` as it is served: after the rewrites, so the historical overview is under `v2/docs/`. */
  readonly page: string;
  /** The page's source file under `docs/`. It differs from `page` for a rewritten page. */
  readonly source: string;
  /** Site-root-relative path of the twin, the page's route with `.md` for `.html`. */
  readonly twin: string;
}

export const AUTHORED_TWINS: readonly AuthoredTwin[] = [
  { page: 'skills.md', source: 'skills.md', twin: '/skills.md' },
  { page: 'stability.md', source: 'stability.md', twin: '/stability.md' },
  { page: 'versions.md', source: 'versions.md', twin: '/versions.md' },
  { page: 'v2/docs/aws-construct-library.md', source: 'aws-construct-library.md', twin: '/v2/docs/aws-construct-library.md' },
];

/** The twin of a served page, by its path under `docs/`, or undefined when the page has none. */
export function authoredTwinFor(page: string): string | undefined {
  return AUTHORED_TWINS.find((entry) => entry.page === page)?.twin;
}
