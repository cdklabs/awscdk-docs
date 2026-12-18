/**
 * The module Enter opens when the filter text is a module's name: `s3`, `aws-s3` or `aws_s3` open the `aws_s3`
 * Overview, `pipelines` the `aws-cdk-lib.pipelines` one, `aws-codestar-alpha` the `@aws-cdk/aws-codestar-alpha` one.
 *
 * Pure functions, no Vue dependency, so the rule is unit-testable with Jest.
 */
import { filterWords, readName, STRUCTURAL_WORDS } from './explorer-filter-results';
import type { ApiSidebarNode, ApiSidebarPackageModule, ApiSidebarPackageModuleData } from './api-sidebar';

/**
 * What Enter opens: the module's name, the word the hint shows after it (`Overview`, kept whole while a long name
 * is cut short) and the page's link.
 */
export interface ModuleTarget {
  readonly name: string;
  readonly suffix: string;
  readonly link: string;
}

/** The library whose submodules are candidates; a submodule of another package is not one. */
const LIBRARY = 'aws-cdk-lib';

interface Candidate {
  /** The module's short name (`readName`): `s3`, `pipelines`, `codestar_alpha`. */
  readonly short: string;
  readonly name: string;
  readonly stem: string;
}

/**
 * The module a page-id stem (`aws-cdk-lib.aws_s3`, `@aws-cdk_aws-codestar-alpha`) is, when it is a candidate: a
 * package of its own, or a module of `aws-cdk-lib` one level down. A structural submodule (`interfaces.aws_s3`,
 * `aws_s3.mixins`, a bare `mixins`) and a submodule of another package (`@aws-cdk/cfn-property-mixins.aws_s3`) are not.
 */
function candidate(stem: string): Candidate | undefined {
  const dot = stem.indexOf('.');
  if (dot === -1) {
    // A package: its id with `/` flattened to `_` (`@aws-cdk_aws-codestar-alpha`); the short name is read from its
    // name after the scope.
    const scoped = stem.startsWith('@') && stem.includes('_');
    const name = scoped ? stem.replace('_', '/') : stem;
    const short = readName(scoped ? stem.slice(stem.indexOf('_') + 1) : stem);
    return short ? { short, name, stem } : undefined;
  }
  const pkg = stem.slice(0, dot);
  const rest = stem.slice(dot + 1);
  // A bare structural submodule (`aws-cdk-lib.mixins`) is no Overview a reader means; `moduleStems` already drops
  // the stems docgen wrote no Overview for.
  if (pkg !== LIBRARY || rest.includes('.') || STRUCTURAL_WORDS.has(rest)) return undefined;
  const short = readName(rest);
  return short ? { short, name: rest, stem } : undefined;
}

/** Expand the compact generated row; all repeated fields derive from its FQN. */
export function decodePackageModules(
  data: ApiSidebarPackageModuleData,
  skeleton: readonly ApiSidebarNode[],
  apiRoot: string,
): ApiSidebarPackageModule[] {
  const root = apiRoot.endsWith('/') ? apiRoot : `${apiRoot}/`;
  const [packedFlags, scopedAssemblies, extras = []] = data;
  const stems = [...new Set(skeleton.flatMap((node) => node.items ?? []).flatMap((section) => section.modules ?? []))];
  const assemblies = [...scopedAssemblies]
    .map((assembly) => ({ assembly, stem: assembly.replace(/\//g, '_') }))
    .sort((a, b) => b.stem.length - a.stem.length);
  const expand = (fqn: string, sectionStem: string, flags: number): ApiSidebarPackageModule => {
    const assembly = fqn.split('.')[0];
    return {
      fqn,
      assembly,
      service: Math.floor(flags / 4) % 2 === 1,
      cloudFormationOnly: flags % 2 === 1,
      ...(flags % 4 >= 2 ? { overview: `${root}docs/${sectionStem}-readme` } : {}),
      sectionStems: sectionStem ? [sectionStem] : [],
    };
  };
  return [
    ...stems.flatMap((sectionStem, index) => {
      const flags = Number(packedFlags[index] ?? '8');
      if (flags === 8) return [];
      const scoped = assemblies.find(({ stem }) => sectionStem === stem || sectionStem.startsWith(`${stem}.`));
      const fqn = scoped
        ? scoped.assembly + sectionStem.slice(scoped.stem.length)
        : sectionStem;
      return [expand(fqn, sectionStem, flags)];
    }),
    ...extras.map(([fqn, flags]) => expand(fqn, fqn.replace(/\//g, '_'), flags)),
  ];
}

/**
 * The page-id stems of every module the served sidebar skeleton lists (the `modules` of its sections, the items of its
 * root nodes; a `modules` list at any other depth is not read) that has an Overview
 * page. The skeleton's package-module data (`decodePackageModules`) flags each module with types by whether docgen
 * wrote its `-readme` page; a module it flags without one (a synthetic mixins-only or `events` submodule,
 * `isSyntheticSubmodule` in `src/docgen/index.ts`) is left out. A module with no types has no record there and keeps
 * its page.
 */
export function moduleStems(nodes: readonly ApiSidebarNode[]): string[] {
  // Section depth only, the same `modules` lists `decodePackageModules` pairs with its Overview flags, so every stem
  // kept here was checked against its flag.
  const out = new Set(nodes.flatMap((node) => node.items ?? []).flatMap((section) => section.modules ?? []));
  const data = nodes[0]?.packageModules;
  if (data) {
    for (const module of decodePackageModules(data, nodes, '/')) {
      if (!module.overview) for (const stem of module.sectionStems) out.delete(stem);
    }
  }
  return [...out];
}

/**
 * The module Overview Enter opens for this filter text: when the text is one word whose reading (`readName`) is the
 * short name of exactly one module. Otherwise none, and Enter keeps its symbol rule. `docsPrefix` is the prefix of
 * every generated page (`API_DOCS_ROOT`).
 */
export function moduleEnterTarget(text: string, stems: readonly string[], docsPrefix: string): ModuleTarget | undefined {
  const words = filterWords(text);
  if (words.length !== 1) return undefined;
  const wanted = readName(words[0]);
  if (!wanted) return undefined;
  const found = new Map<string, Candidate>();
  for (const stem of stems) {
    const hit = candidate(stem);
    if (hit?.short === wanted) found.set(hit.stem, hit);
  }
  if (found.size !== 1) return undefined;
  const [hit] = found.values();
  return { name: hit.name, suffix: 'Overview', link: `${docsPrefix}${hit.stem}-readme` };
}
