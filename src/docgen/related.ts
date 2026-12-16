import * as spec from '@jsii/spec';
import { relatedFileOf, type RelatedPage, type RelatedRow, type RelatedService } from '../related-rows.js';
import { rowFact, rowPageId, type RowStability } from '../sidebar-rows.js';
import { cfnMetadata, cfnResourceRef, type ConstructLevel, type TypeIndex } from './constructs.js';
import { classLineage } from './interfaces.js';
import type { MemberRef } from './layout.js';
import type { SidebarItem } from './sidebar.js';
import type { LinkResolver } from './signatures.js';
import { buildSubclassIndex } from './subclasses.js';

/**
 * The usage indexes the Related view reads: who takes a type, returns it, hands it out, takes it as props, or has a
 * property of it.
 */
interface RelatedUsage {
  readonly propsUsers: ReadonlyMap<string, readonly string[]>;
  readonly propertyIn: ReadonlyMap<string, readonly string[]>;
  readonly obtainableFrom: ReadonlyMap<string, readonly MemberRef[]>;
  readonly argumentIn: ReadonlyMap<string, readonly MemberRef[]>;
  readonly returnedBy: ReadonlyMap<string, readonly MemberRef[]>;
}

/** What the generated sidebar says about one type row, by the row's link. */
export interface RelatedFacts {
  /** The label of the section that holds the row: a service name, or a Framework section's name. */
  readonly section: string;
  readonly level?: ConstructLevel;
  readonly stability?: RowStability;
  readonly covered?: boolean;
}

interface RelatedContext {
  readonly index: TypeIndex;
  readonly usage: RelatedUsage;
  readonly linkFor: LinkResolver;
  readonly facts: ReadonlyMap<string, RelatedFacts>;
}

/** The facts of every type row of the generated sidebar, by link, with the label of the section that holds it. */
export function relatedFacts(sidebar: readonly SidebarItem[]): Map<string, RelatedFacts> {
  const facts = new Map<string, RelatedFacts>();
  const walk = (items: readonly SidebarItem[], section: string): void => {
    for (const item of items) {
      if (item.items) {
        // A Framework module nested under a library (`pipelines` under `aws-cdk-lib`) lists its own modules: it is
        // a section of its own, so its types are not of the library's core.
        walk(item.items, item.modules ? item.label ?? item.text : section);
      } else if (item.link && item.kind) {
        facts.set(item.link, {
          section,
          ...(item.level ? { level: item.level } : {}),
          ...(item.stability ? { stability: item.stability } : {}),
          ...(item.covered ? { covered: true } : {}),
        });
      }
    }
  };
  for (const root of sidebar) {
    for (const section of root.items ?? []) {
      walk(section.items ?? [], section.label ?? section.text);
    }
  }
  return facts;
}

function prefixOf(type: spec.Type): string {
  return type.namespace ? `${type.assembly}.${type.namespace}` : type.assembly;
}

function classAt(fqn: string, index: TypeIndex): spec.ClassType | undefined {
  const type = index.get(fqn)?.type;
  return type && spec.isClassType(type) ? type : undefined;
}

function interfaceAt(fqn: string, index: TypeIndex): spec.InterfaceType | undefined {
  const type = index.get(fqn)?.type;
  return type && spec.isInterfaceType(type) ? type : undefined;
}

/**
 * Whether a class is an L1 of the resource another class is for: both name one CloudFormation resource type. The
 * other class names it through the resource it wraps, or carries the type itself, as a hand-written L2 can.
 */
function isL1Of(l1: spec.ClassType, resource: spec.ClassType, index: TypeIndex): boolean {
  const resourceType = l1.docs?.custom?.cloudformationResource;
  return resourceType !== undefined && cfnMetadata(resource, index)?.resourceType === resourceType;
}

/** The class a page's resource is named after, and the L1 the page reached it through, when it did. */
interface PageResource {
  readonly resource: spec.ClassType;
  readonly l1?: string;
}

/**
 * The class a page's resource is named after: `Queue` for `Queue`, `CfnQueue`, `IQueue`, `QueueProps` and
 * `CfnQueueProps`. `Cfn<Name>` names `<Name>` only as an L1 of it: `CfnResource` is no L1 of `Resource`, so it is
 * its own, as is any class with no such sibling. An interface or struct follows the class it is named after, and
 * has no resource without one. A page that reaches its resource through an L1 keeps that L1: a namespace can
 * have its own L1 of a resource type whose first L1 lives in another one.
 */
function resourceOf(type: spec.Type, index: TypeIndex): PageResource | undefined {
  const sibling = (name: string) => (name ? classAt(`${prefixOf(type)}.${name}`, index) : undefined);
  if (spec.isClassType(type)) {
    const named = /^Cfn[A-Z]/.test(type.name) ? sibling(type.name.slice(3)) : undefined;
    return named && isL1Of(type, named, index) ? { resource: named, l1: type.fqn } : { resource: type };
  }
  if (spec.isInterfaceType(type)) {
    const owner = (type.name.endsWith('Props') ? sibling(type.name.slice(0, -'Props'.length)) : undefined)
      ?? (/^I[A-Z]/.test(type.name) ? sibling(type.name.slice(1)) : undefined);
    return owner ? resourceOf(owner, index) : undefined;
  }
  return undefined;
}

/** The first initializer parameter of a class whose type is a struct. */
function propsStruct(type: spec.ClassType, index: TypeIndex): string | undefined {
  for (const param of type.initializer?.parameters ?? []) {
    if (spec.isNamedTypeReference(param.type) && interfaceAt(param.type.fqn, index)?.datatype) {
      return param.type.fqn;
    }
  }
  return undefined;
}

/**
 * A class with more direct subclasses than this gets their count instead of their rows, and so does a type with more
 * types that have a property of it, which keeps the related file that holds the type (`relatedFileOf`), fetched when
 * a reader opens the Related view, small.
 */
export const EXTENDED_BY_LIMIT = 500;

const byText = (a: { text: string }, b: { text: string }): number => {
  const [x, y] = [a.text.toLowerCase(), b.text.toLowerCase()];
  if (x !== y) return x < y ? -1 : 1;
  return a.text < b.text ? -1 : a.text > b.text ? 1 : 0;
};

/**
 * The related types of one page, in the groups the Related view shows: the first names the relation (the same
 * resource, the constructor's struct, the implementing class), the types of other services whose members take,
 * return or hand out the type, and the type's own hierarchy.
 * Undefined for a page that is not a class, interface or struct, or that the sidebar has no row for.
 */
export function relatedTypes(fqn: string, context: RelatedContext): RelatedPage | undefined {
  const { index, usage, linkFor, facts } = context;
  const type = index.get(fqn)?.type;
  const pageLink = linkFor(fqn);
  const pageFacts = pageLink ? facts.get(pageLink) : undefined;
  if (!type || !pageFacts || !(spec.isClassType(type) || spec.isInterfaceType(type))) {
    return undefined;
  }

  const rowOf = (target: string): (RelatedRow & { readonly fqn: string; readonly section: string }) | undefined => {
    const link = linkFor(target);
    const fact = link ? facts.get(link) : undefined;
    const entry = index.get(target);
    if (!link || !fact || !entry || target === fqn) return undefined;
    return {
      fqn: target,
      section: fact.section,
      text: entry.type.name,
      link,
      ...(fact.level ? { level: fact.level } : {}),
      ...(fact.stability ? { stability: fact.stability } : {}),
      ...(fact.covered ? { covered: true } : {}),
    };
  };
  const strip = ({ fqn: _fqn, section: _section, ...row }: RelatedRow & { fqn: string; section: string }): RelatedRow =>
    row;
  const rows = (targets: readonly (string | undefined)[]): RelatedRow[] => {
    const seen = new Set<string>();
    const out: RelatedRow[] = [];
    for (const target of targets) {
      if (!target || seen.has(target)) continue;
      seen.add(target);
      const row = rowOf(target);
      if (row) out.push(strip(row));
    }
    return out;
  };

  const found = resourceOf(type, index);
  const isResourcePage = found !== undefined && cfnMetadata(found.resource, index) !== undefined;
  const same = found && isResourcePage
    ? rows([
      found.resource.fqn,
      found.l1 ?? cfnResourceRef(found.resource, index)?.l1Fqn,
      propsStruct(found.resource, index),
      interfaceAt(`${prefixOf(found.resource)}.I${found.resource.name}`, index)?.fqn,
    ])
    : [];
  const parameter = !isResourcePage && spec.isClassType(type) ? rows([propsStruct(type, index)]) : [];
  const implementer = !isResourcePage && spec.isInterfaceType(type) && !type.datatype && /^I[A-Z]/.test(type.name)
    ? classAt(`${prefixOf(type)}.${type.name.slice(1)}`, index)
    : undefined;
  const implementedBy = implementer && classLineage(implementer, index).interfaces.includes(fqn)
    ? rows([implementer.fqn])
    : [];

  const subjects = [fqn];
  if (spec.isClassType(type)) {
    const own = interfaceAt(`${prefixOf(type)}.I${type.name}`, index);
    if (own) subjects.push(own.fqn);
  }
  const owners = new Set<string>();
  for (const subject of subjects) {
    for (const map of [usage.argumentIn, usage.returnedBy, usage.obtainableFrom]) {
      for (const ref of map.get(subject) ?? []) owners.add(ref.ownerFqn);
    }
  }
  const services = new Map<string, (RelatedRow & { fqn: string; section: string })[]>();
  for (const owner of owners) {
    const row = rowOf(owner);
    if (!row || row.section === pageFacts.section) continue;
    services.set(row.section, [...services.get(row.section) ?? [], row]);
  }
  // The rows of one sub-heading A to Z; a name that repeats under it carries its namespace.
  const sorted = (items: readonly (RelatedRow & { fqn: string; section: string })[]): RelatedRow[] => {
    const names = new Map<string, number>();
    for (const item of items) names.set(item.text, (names.get(item.text) ?? 0) + 1);
    const noted = items.map((item) => {
      const entry = index.get(item.fqn)!.type;
      return names.get(item.text)! > 1 ? { ...strip(item), note: prefixOf(entry) } : strip(item);
    });
    return noted.sort((a, b) => byText(a, b) || (a.link < b.link ? -1 : 1));
  };
  const works: RelatedService[] = [...services.entries()]
    .map(([text, items]) => ({ text, items: sorted(items) }))
    .sort(byText);

  const parents = spec.isClassType(type)
    ? rows([...classLineage(type, index).ancestors].reverse())
    : rows(type.interfaces ?? []);
  const implemented = spec.isClassType(type) ? rows(classLineage(type, index).interfaces) : [];
  // The direct subclasses only: the index holds every descendant, and a deeper one is a row of its own base.
  const children = spec.isClassType(type)
    ? sorted((buildSubclassIndex(index).get(fqn) ?? [])
      .filter((child) => classAt(child, index)?.base === fqn)
      .flatMap((child) => rowOf(child) ?? []))
    : [];
  // A static property of the type is also a way to obtain it, so an owner that is already a row under a service is
  // not listed again here.
  const listed = new Set([...services.values()].flatMap((items) => items.map((item) => item.fqn)));
  const factories = new Set((usage.obtainableFrom.get(fqn) ?? [])
    .filter((ref) => ref.kind === 'property').map((ref) => ref.ownerFqn));
  const holders = sorted((usage.propertyIn.get(fqn) ?? [])
    .filter((holder) => !(factories.has(holder) && listed.has(holder)))
    .flatMap((holder) => rowOf(holder) ?? []));
  const propsUsers = spec.isInterfaceType(type) && type.datatype ? rows(usage.propsUsers.get(fqn) ?? []) : [];

  return {
    name: type.name,
    namespace: prefixOf(type),
    ...(same.length > 0 ? { same } : {}),
    ...(parameter.length > 0 ? { parameter } : {}),
    ...(implementedBy.length > 0 ? { implementedBy } : {}),
    ...(works.length > 0 ? { works } : {}),
    ...(parents.length > 0 ? { extends: parents } : {}),
    ...(implemented.length > 0 ? { implements: implemented } : {}),
    ...listOrCount(children, 'extendedBy', 'extendedByCount'),
    ...(propsUsers.length > 0 ? { propsUsers } : {}),
    ...listOrCount(holders, 'usedAsProperty', 'usedAsPropertyCount'),
  };
}

/**
 * A list's rows under `key`, or, above `EXTENDED_BY_LIMIT`, their number by filter fact under `countKey`, so the view
 * counts the rows the filter settings keep. Nothing for an empty list.
 */
function listOrCount(
  rows: readonly RelatedRow[], key: 'extendedBy' | 'usedAsProperty', countKey: 'extendedByCount' | 'usedAsPropertyCount',
): Partial<RelatedPage> {
  if (rows.length === 0) return {};
  if (rows.length <= EXTENDED_BY_LIMIT) return { [key]: rows };
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const fact = rowFact(row, undefined);
    counts[fact] = (counts[fact] ?? 0) + 1;
  }
  return { [countKey]: counts };
}

/**
 * The related types of every class, interface and struct page, spread over the served files by page id
 * (`relatedFileOf`): each file is keyed by page id, and the Related view fetches the one of the page it is on.
 */
export function relatedChunks(fqns: Iterable<string>, context: RelatedContext): Map<number, Record<string, RelatedPage>> {
  const chunks = new Map<number, Record<string, RelatedPage>>();
  for (const fqn of fqns) {
    const page = relatedTypes(fqn, context);
    if (!page) continue;
    const id = rowPageId(context.linkFor(fqn));
    const file = relatedFileOf(id);
    const chunk = chunks.get(file) ?? {};
    chunk[id] = page;
    chunks.set(file, chunk);
  }
  return chunks;
}
