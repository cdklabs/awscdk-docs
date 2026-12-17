// Pages that exist in the e2e fixture build (scripts/e2e-fixture-prune.cjs
// keeps the services and modules its DEFAULT_SERVICES and DEFAULT_MODULES
// name), at the historical /v2/docs/ canonical shape.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { relatedFileOf, type RelatedPage } from '../../src/related-rows.js';

export const TOPIC_PAGE = '/v2/docs/aws-cdk-lib.aws_sns.Topic.html';
export const QUEUE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.Queue.html';
export const QUEUE_PROPS_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueProps.html';
export const IQUEUE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.IQueue.html';
export const QUEUE_ENCRYPTION_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueEncryption.html';
export const SQS_OVERVIEW_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs-readme.html';
export const SNS_OVERVIEW_PAGE = '/v2/docs/aws-cdk-lib.aws_sns-readme.html';
/** The `aws-cdk-lib` overview: its README carries note callouts, one with a link and one with inline code. */
export const CORE_OVERVIEW_PAGE = '/v2/docs/aws-cdk-lib-readme.html';
/** The `constructs` overview: an info callout with inline code. */
export const CONSTRUCTS_OVERVIEW_PAGE = '/v2/docs/constructs-readme.html';
// An L1. Its header chip is the "Generated at build time" label rather than a Source
// link, which is the other shape the page title has to stay clean of.
export const CFN_QUEUE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.CfnQueue.html';
// A NESTED type: its page name is `CfnTopic.SubscriptionProperty`, one trail
// segment that itself contains a dot. The breadcrumb's copied text only equals
// the FQN because that segment carries its enclosing type.
export const NESTED_TYPE_PAGE = '/v2/docs/aws-cdk-lib.aws_sns.CfnTopic.SubscriptionProperty.html';
/** A Facade class: the fixture surfaces `QueueGrants`. */
export const QUEUE_GRANTS_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueGrants.html';
/** An abstract L2 construct: jsii flags `QueueBase` abstract, so its row reads `L2 construct · Abstract · Stable`. */
export const ABSTRACT_CONSTRUCT_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueBase.html';
/** An abstract plain class: jsii flags `FilterOrPolicy` abstract, so its row reads `Class · Abstract · Stable`. */
export const ABSTRACT_CLASS_PAGE = '/v2/docs/aws-cdk-lib.aws_sns.FilterOrPolicy.html';
/**
 * A type whose OWN stability is `deprecated`, inside a stable package: its header strikes the title, chips
 * `Deprecated` and carries the reason as a note. The fixture keeps `region-info` for this page and the two below,
 * which the deprecation marks use.
 */
export const DEPRECATED_TYPE_PAGE = '/v2/docs/aws-cdk-lib.region_info.Default.html';
/** A type that is not deprecated, with a deprecated member (`servicePrincipal`): its outline entry is struck. */
export const FACT_NAME_PAGE = '/v2/docs/aws-cdk-lib.region_info.FactName.html';
/** A module overview whose type list holds a deprecated type (`Default`) beside types that are not. */
export const REGION_INFO_OVERVIEW_PAGE = '/v2/docs/aws-cdk-lib.region_info-readme.html';
/**
 * A page of a framework module that has a sidebar chunk of its own (`aws-cdk-lib.triggers`), while its row in the
 * Explorer's Framework view sits under the `aws-cdk-lib` library, whose chunk is another file.
 */
export const TRIGGER_PAGE = '/v2/docs/aws-cdk-lib.triggers.Trigger.html';
/**
 * A type page of an experimental package: it carries the experimental banner above the title and the only link in
 * the chip row, the Experimental chip, which points at the stability guide.
 */
export const EXPERIMENTAL_TYPE_PAGE = '/v2/docs/@aws-cdk_aws-codestar-alpha.GitHubRepository.html';
/**
 * A class with four static factories of its own type (`existsFilter`, `notExistsFilter`, `numericFilter`,
 * `stringFilter`): the only fixture type whose `obtainable from` row overflows its two-line budget.
 */
export const SUBSCRIPTION_FILTER_PAGE = '/v2/docs/aws-cdk-lib.aws_sns.SubscriptionFilter.html';
// A long CamelCase title that wraps on a phone-sized viewport.
export const LONG_TITLE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.CfnQueueInlinePolicyProps.html';
export const API_OVERVIEW = '/v2/';
// The hand-written agent-skills page. It is the OTHER page with no resolved
// sidebar besides the home page — themeConfig.sidebar is keyed only on
// /api/ — which is what makes it the second half of the cross-page navbar
// geometry assertion. The fixture prune keeps the hand-written pages, so it
// is served by the e2e build.
export const SKILLS_PAGE = '/skills.html';
// The hand-written versions page, which lists live release data.
export const VERSIONS_PAGE = '/versions.html';
// The authored construct-library overview, served here through a VitePress rewrite.
export const CONSTRUCT_LIBRARY_PAGE = '/v2/docs/aws-construct-library.html';
// A class page with descendants, for the subclasses list. The
// pruned fixture keeps the `constructs` module, and `Construct` is the base of
// everything in it — the one page in the fixture with enough subclasses to
// exercise the overflow disclosure.
export const CONSTRUCT_PAGE = '/v2/docs/constructs.Construct.html';
export const IMIXIN_PAGE = '/v2/docs/constructs.IMixin.html';
/** A mixin class page the fixture serves: its page chip and its link preview read `Mixin`. */
export const MIXIN_CLASS_PAGE = '/v2/docs/aws-cdk-lib.aws_lambda.mixins.FunctionRuntimeConfig.html';
/** A `returned by` row with no `obtainable from` row above it: `Node.findChild` and its siblings hand out an `IConstruct`. */
const ICONSTRUCT_PAGE = '/v2/docs/constructs.IConstruct.html';
/**
 * An enum page. Its block comes from the enum path (`renderUsageBar`) and holds member rows alone — `Node.findAll`
 * takes the enum — so the landmark reads `Type relations`.
 */
const CONSTRUCT_ORDER_PAGE = '/v2/docs/constructs.ConstructOrder.html';

// A spec cannot spell out a content hash, so both helpers below read the emitted directory. Lazily, so importing
// the constants above does not need a built site.
const API_SIDEBAR_DIR = fileURLToPath(new URL('../../docs/public/api-sidebar', import.meta.url));

/** Served path of a content-hashed api-sidebar asset, by its base name. */
export function apiSidebarAssetPath(base: string): string {
  const pattern = new RegExp(`^${base}\\.[0-9a-f]{8}\\.js$`);
  const file = readdirSync(API_SIDEBAR_DIR).find((name) => pattern.test(name));
  if (!file) {
    throw new Error(`no generated ${base} asset under docs/public/api-sidebar/`);
  }
  return `/api-sidebar/${file}`;
}

/**
 * The Services sections of the served sidebar skeleton and, by its chunk name, a section's rows, as the fixture build
 * wrote them. Which services and rows exist changes between CDK releases, so a spec reads them here.
 */
export function servedServices(): { text: string; chunk: string; facts: string }[] {
  const file = apiSidebarAssetPath('sidebar').slice('/api-sidebar'.length);
  const skeleton = JSON.parse(readFileSync(`${API_SIDEBAR_DIR}${file}`, 'utf-8'));
  return skeleton.find((root: { text: string }) => root.text === 'Services').items;
}

export function servedChunk<T>(chunk: string): T[] {
  return JSON.parse(readFileSync(`${API_SIDEBAR_DIR}/chunks/${chunk}`, 'utf-8'));
}

/**
 * The related types of one page as the fixture build wrote them. Which rows exist and which are experimental changes
 * between CDK releases, so a spec reads them here instead of spelling them out.
 */
export function relatedPage(fqn: string): RelatedPage {
  const related = JSON.parse(readFileSync(`${API_SIDEBAR_DIR}/related/${relatedFileOf(fqn)}.json`, 'utf-8'))[fqn];
  if (!related) {
    throw new Error(`no related types for ${fqn} under docs/public/api-sidebar/related/`);
  }
  return related;
}

/** Chunk base name from a served chunk URL, dropping the content hash so a spec can name the section it expects. */
export function chunkBase(url: string): string {
  return url.replace(/^.*\/api-sidebar\/chunks\//, '').replace(/\.[0-9a-f]{8}\.js$/, '');
}

// Representative pages for the site-wide e2e specs. The axe-core audit and
// the other site-wide specs import this one list so they cannot drift apart:
// adding a page here adds it to every spec that imports it. The Lighthouse
// gate does not use it; it reads its own page list from lighthouse.config.json.
//
// The set is the home page plus a sample of API pages, and deliberately
// includes pages carrying the custom interactive components — the navbar
// filter and language toggle render on every page, while a class page also
// mounts the lazy API sidebar, the language tab strips and the type
// tooltips. Those are exactly the JS-driven surfaces a static checker
// cannot see, which is why the audit drives real rendered pages.
export const REPRESENTATIVE_PAGES = [
  '/',
  API_OVERVIEW,
  SQS_OVERVIEW_PAGE,
  TOPIC_PAGE,
  // The hierarchy block's per-row overflow disclosure is one of those custom
  // interactive surfaces, and this is the only audited page carrying one: the
  // relation rows only appear on a type with descendants or implementors,
  // which none of the pages above has.
  CONSTRUCT_PAGE,
  // The `obtainable from` row and its overflow disclosure: no page above has a
  // static member returning its own type, so the audits would never see it.
  SUBSCRIPTION_FILTER_PAGE,
  // Both entry shapes of a `used as argument in` row, with its overflow
  // disclosure: a method entry, whose member name is a variant span inside the
  // link, and initializer entries, one of which carries a same-name note
  // (`SqsDestination (initializer) (aws_appconfig)`).
  IQUEUE_PAGE,
  // A `returned by` row, and a block of member rows alone, which is the enum
  // path (`renderUsageBar`) and the `Type relations` landmark.
  ICONSTRUCT_PAGE,
  CONSTRUCT_ORDER_PAGE,
  // The two header states no page above renders: a struck title with its
  // deprecation note, and the Experimental chip, the chip row's only link and
  // so the only part of the row with a contrast and target-size obligation of
  // its own.
  DEPRECATED_TYPE_PAGE,
  EXPERIMENTAL_TYPE_PAGE,
  // A page with the page frame and no Explorer: the header row and the Focus mode switch without a sidebar, and
  // the emptiest outline, since this page lists no headings.
  VERSIONS_PAGE,
] as const;

// Severities that FAIL the accessibility gate. Moderate and minor
// findings are printed for information but do not fail CI: this codebase is
// being gated for the first time, and a gate that fires on cosmetic nits on
// day one gets switched off rather than fixed.
export const FAILING_IMPACTS = ['critical', 'serious'] as const;

/**
 * The lucide icon a `.glyph` mask paints, read from its computed mask. An unresolved CSS `url()` only warns at
 * build time, so this is what proves the icon reached the stylesheet.
 */
export async function glyphIcon(glyph: Locator): Promise<string | undefined> {
  const mask = await glyph.evaluate((el) => getComputedStyle(el).maskImage);
  return /^url\("data:image\/svg\+xml,.*lucide-(?!static)([a-z0-9-]+)/.exec(mask)?.[1];
}

/** Fails the file holding every chunk, so a filter falls back to fetching each chunk on its own. */
export function refuseCombinedChunks(page: Page): Promise<void> {
  return page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, (route) => route.abort());
}

/**
 * Filter settings that show every row, for specs about how the Explorer lists and renders its rows rather than what
 * the settings hide (test/e2e/explorer-filter.spec.ts checks the defaults).
 */
export function showEveryRow(page: Page): Promise<void> {
  return page.addInitScript(() => {
    window.localStorage.setItem(
      'cdk-docs-explorer-filter-settings',
      JSON.stringify({ constructs: 'all', deprecated: true, experimental: true, helperTypes: true }),
    );
  });
}
