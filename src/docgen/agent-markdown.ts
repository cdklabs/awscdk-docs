/**
 * Agent-oriented Markdown: the twin of a site page, for every generated API page and every hand-written page with
 * the page frame, with the site chrome removed.
 *
 * The canonical pages are VitePress-flavored — frontmatter, a breadcrumb `<nav>`, `<Badge>` components, Pagefind
 * markers, `:::` containers, one `.lang-variant` copy of every signature per enabled language, and member lists
 * and type hierarchies written as inline HTML. This module turns that string into plain Markdown an agent can
 * consume: type-page and README examples and initializer signatures in every enabled language, each copy after a
 * language label (a copy docgen filled with the TypeScript source is named on the TypeScript label, not repeated);
 * member `@example` blocks once, in TypeScript, as on the page; member names, types and inline signatures in the
 * canonical language only; headings, prose, fenced code and tables once; site links made absolute; member lists
 * rewritten as bullet lists; everything that exists for the browser dropped.
 *
 * It is a transform over the finished page rather than a second renderer so there is one source of truth for the
 * documentation content itself. The HTML is walked with a real parser: the member markup nests spans several deep
 * and a regex cannot pair those tags reliably.
 */
import { DomUtils, ElementType, parseDocument } from 'htmlparser2';
import { API_ROOT } from '../site-routes.js';
import { SECTION_ANCHORS } from './anchors.js';
import { tokenizeFences } from './fences.js';
import { DEFAULT_LANGUAGE, FENCE_LANG, LANGUAGES } from './languages.js';
import { TYPE_METADATA_OPEN } from './layout.js';
import { pageHref, siteBase } from './links.js';
import { docsSiteUrl } from './versions.js';

/** The whole generated metadata table, matched from the exact opening tag `renderTypeMetadata` writes. */
const METADATA_TABLE = new RegExp(
  `${TYPE_METADATA_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?</table>`,
  'g',
);

// Node types come from the parser's own signatures so no second package has to be pinned for them.
type Node = ReturnType<typeof parseDocument>['children'][number];
type Element = NonNullable<ReturnType<typeof DomUtils.findOne>>;
type Text = Extract<Node, { nodeType: 3 }>;

const isText = (n: Node): n is Text => n.type === ElementType.Text;
const isElement = (n: Node): n is Element => n.type === ElementType.Tag;

/**
 * Restores the placeholders `protectCode` planted, for renderers that must see real text before they emit: a member
 * body indented under its bullet (a fence that is still a placeholder would get only its opening line indented), and
 * variant copies, whose first fence tag marks a TypeScript fallback. Set per transform; the renderer is synchronous.
 */
let restoreProtected: (s: string) => string = (s) => s;
/** Site URL the current transform joins links onto; set per transform, like restoreProtected. */
let publishedSiteUrl = '';

/** Result of transforming one page. */
interface AgentMarkdown {
  readonly markdown: string;
}

/** Produce the agent-oriented twin of a site page: a generated API page or a hand-written page with the frame. */
export function toAgentMarkdown(page: string, siteUrl = docsSiteUrl()): AgentMarkdown {
  const protectedPage = protectCode(stripFrontmatter(page));
  const { restore } = protectedPage;
  // The `{role=list}` line docgen writes after each module type list is a markdown-it-attrs block: it sets the list
  // role in the browser and is not Markdown. Fenced code is still a placeholder here, so a sample's own line stays.
  const text = protectedPage.text.replace(/^\{role=list\}[ \t]*\n?/gm, '');
  restoreProtected = restore;
  publishedSiteUrl = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
  // `<Badge … />` is a Vue component, self-closed in the source; without the flag the parser would open it and
  // swallow the rest of the page. Tag names keep their case so an unknown one can be put back verbatim.
  const doc = parseDocument(text, {
    decodeEntities: true,
    recognizeSelfClosing: true,
    lowerCaseTags: false,
    lowerCaseAttributeNames: false,
  });
  let out = doc.children.map((n) => render(n)).join('');
  out = restore(out);
  out = unwrapContainers(out);
  // Explicit heading anchors (`## Title {#id}`) are markdown-it-attrs syntax, not Markdown.
  out = out.replace(/^(#{1,6} .*?) \{#[^}\n]*\}$/gm, '$1');
  out = out.replace(/[ \t]+$/gm, '');
  return { markdown: `${collapseBlankLines(out).trim()}\n` };
}

/**
 * Add one string-valued key to a page's frontmatter, opening a block when the page has none. Frontmatter must stay
 * the very first thing in the file or VitePress ignores it, so by default the key is inserted directly after the
 * opening `---`; `at: 'end'` places it just before the closing `---` instead, leaving the existing first key first.
 * With `keepExisting`, a page whose block already has the key is returned unchanged, so an authored value wins.
 */
export function withFrontmatterKey(
  page: string, key: string, value: string, at: 'start' | 'end' = 'start', keepExisting = false,
): string {
  const line = `${key}: ${JSON.stringify(value)}`;
  if (!page.startsWith('---\n')) {
    return `---\n${line}\n---\n\n${page}`;
  }
  const close = page.indexOf('\n---\n', 3);
  if (keepExisting && close >= 0 && page.slice(4, close + 1).split('\n').some((l) => l.startsWith(`${key}:`))) {
    return page;
  }
  return at === 'end' && close >= 0
    ? `${page.slice(0, close + 1)}${line}${page.slice(close)}`
    : `---\n${line}\n${page.slice(4)}`;
}

function stripFrontmatter(s: string): string {
  return s.replace(/^---\n[\s\S]*?\n---\n+/, '');
}

/**
 * Documentation text legitimately contains `<`: generics and placeholders in code (`add<Event>Notification`,
 * `<CloudFront distribution ID>`), CommonMark autolinks (`<https://…>`) and bare placeholders (`<Stack>`) in README
 * prose, which reaches the page verbatim. Fenced and indented code, and every angle-bracketed token that is not one
 * of the `KNOWN_TAGS`, are swapped for placeholders before the HTML parse and put back afterwards, byte for byte. The
 * generated `type-metadata` table is the one exception: its exact markup passes through to the parser whole, so table
 * tags elsewhere (README tables, `<Table>` generics, `<table name>` placeholders) stay literal. Fences come from the
 * shared tokenizer every other fence-aware pass uses; a fence's info string keeps only its language tag, dropping
 * the `type-links=…` attribute that drives hover links.
 */
function protectCode(s: string): { text: string; restore: (out: string) => string } {
  const slots: string[] = [];
  const metadataTags: string[] = [];
  const keep = (literal: string): string => {
    slots.push(literal);
    return `\u0000${slots.length - 1}\u0000`;
  };
  const keepMetadataTag = (tag: string): string => {
    metadataTags.push(tag);
    return `\u0001${metadataTags.length - 1}\u0001`;
  };
  const text = tokenizeFences(s)
    .map((span) => {
      if (span.kind === 'code') {
        const [opener, ...rest] = span.text.split('\n');
        const lang = (span.info ?? '').trim().split(/\s+/)[0] ?? '';
        const fence = span.info ? opener.slice(0, opener.length - span.info.length) + lang : opener;
        return keep([fence, ...rest].join('\n'));
      }
      return span.text
        // Only the exact generated metadata table enters the parser; table-shaped documentation stays literal.
        .replace(METADATA_TABLE, (table) =>
          table.replace(/<[^<>]+>/g, keepMetadataTag))
        // Indented code blocks: a run of lines indented four columns after a blank line (or the span start). Docgen
        // escapes docstring prose without recognizing this form, so the block is decoded back to what was written.
        .replace(/(^|\n\n)((?:(?: {4}|\t)[^\n]*(?:\n|$))+)/g, (_m, lead: string, block: string) =>
          lead + keep(decodeEntities(block)))
        // Anything in angle brackets that is not one of the `KNOWN_TAGS` is text: autolinks, placeholders,
        // generics inside code spans. Code spans themselves stay in the parse so escaped text in them is decoded.
        .replace(/<(\/?[^\s<>/][^<>]*)>/g, (m, inner: string) => (isKnownTag(inner) ? m : keep(m)));
    })
    .join('\n')
    .replace(/\u0001(\d+)\u0001/g, (_m, i: string) => metadataTags[Number(i)]);
  const restore = (out: string): string => out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => slots[Number(i)]);
  return { text, restore };
}

function collapseBlankLines(s: string): string {
  return s.replace(/\n{3,}/g, '\n\n');
}

/** `::: kind Title` … `:::` containers become blockquotes with the title in bold. */
function unwrapContainers(s: string): string {
  const container = /^::: *(\w+)(?: +(.*))?\n([\s\S]*?)^:::\s*$/gm;
  return s.replace(container, (_m, _kind: string, title: string | undefined, body: string) => {
    const lines = body.trim().split('\n').map((l) => (l ? `> ${l}` : '>'));
    return title ? [`> **${title}**`, '>', ...lines].join('\n') : lines.join('\n');
  });
}

// ---------------------------------------------------------------------------------------------------------------
// DOM → Markdown

const classes = (el: Element): Set<string> => new Set((el.attribs.class ?? '').split(/\s+/).filter(Boolean));

// The fence tag that marks a TypeScript fallback copy: `renderReadmeBody` in index.ts fills an untranslated language
// with the TypeScript source via `fenceFor(…, 'ts')`, which resolves to `FENCE_LANG.ts`.
const TS_FENCE_TAG = FENCE_LANG[DEFAULT_LANGUAGE];
const LANGUAGE_LABEL = new Map<string, string>(LANGUAGES.map((l) => [l.id, l.label]));
const isVariant = (n: Node): n is Element => isElement(n) && classes(n).has('lang-variant');
const languageLabel = (variant: Element): string =>
  LANGUAGE_LABEL.get(variant.attribs['data-lang']) ?? variant.attribs['data-lang'] ?? '';

/**
 * The group of sibling `.lang-variant` elements that starts at `el`: one per language docgen embedded (every enabled
 * language, or fewer for a type example with an untranslated language), in the site's language order, side by side.
 * Whitespace between them is skipped. A language seen twice starts the next group.
 */
function variantGroup(el: Element): Element[] {
  const siblings = el.parent?.children ?? [el];
  const group: Element[] = [];
  for (let i = siblings.indexOf(el); i < siblings.length; i++) {
    const n = siblings[i];
    if (isVariant(n)) {
      if (group.some((v) => v.attribs['data-lang'] === n.attribs['data-lang'])) break;
      group.push(n);
    } else if (!(isText(n) && n.data.trim() === '')) {
      break;
    }
  }
  return group;
}

/**
 * Whether `el` is the first variant of its group: the first variant docgen emits is the canonical one, TypeScript
 * when it is enabled and otherwise the first enabled language.
 */
function startsVariantGroup(el: Element): boolean {
  const siblings = el.parent?.children ?? [el];
  // Walk back to the first variant of the contiguous run, which can hold several groups, then step through them.
  let start = siblings.indexOf(el);
  for (let i = start - 1; i >= 0; i--) {
    const n = siblings[i];
    if (isVariant(n)) start = i;
    else if (!(isText(n) && n.data.trim() === '')) break;
  }
  let head = siblings[start] as Element;
  while (head !== el) {
    const group = variantGroup(head);
    if (group.includes(el)) return false;
    const next = group[group.length - 1];
    head = siblings.slice(siblings.indexOf(next) + 1).find(isVariant)!;
  }
  return true;
}

/**
 * One group of language variants. A block variant (an example) is repeated once per language, each copy after a
 * plain label line naming its language (see `renderBlockGroup`). An inline variant (a name in prose or a parameter
 * list) keeps the canonical spelling only: the first variant, TypeScript when it is enabled.
 */
function renderVariantGroup(group: Element[]): string {
  if (group.length === 1 || group[0].name.toLowerCase() !== 'div') return children(group[0]);
  // Each copy is rendered once. Protected code is a placeholder per occurrence, so fences are read only once restored.
  const copies = new Map(group.map((v) => {
    const raw = children(v).trim();
    return [v, { raw, text: restoreProtected(raw) }] as const;
  }));
  return renderBlockGroup(group, copies);
}

function children(el: Element): string {
  return el.children.map((n) => render(n)).join('');
}

/**
 * A block group (examples), one copy per language in the site's language order. A copy in another language whose
 * first fence is tagged `ts` is the TypeScript source docgen fills in for a snippet that was not translated; the
 * TypeScript copy itself is never one, whatever its fences. That fallback is never labeled as its own language. With
 * TypeScript enabled,
 * the TypeScript copy's label names the languages that fall back on it (`TypeScript (also shown for Python):`) and
 * the fallbacks are not repeated. Without TypeScript, one fallback copy stands in, at the position of the first
 * language that uses it, labeled `TypeScript (shown for Python):`.
 */
function renderBlockGroup(group: Element[], copies: Map<Element, { raw: string; text: string }>): string {
  const fenceLang = (v: Element) => /^ {0,3}(?:`{3,}|~{3,})([^\s`]*)/m.exec(copies.get(v)!.text)?.[1];
  // Only a `ts` fence in another language's copy is the fill; a copy that leads with a shell or JSON fence is its own.
  const isFallback = (v: Element) => v.attribs['data-lang'] !== DEFAULT_LANGUAGE
    && fenceLang(v) === TS_FENCE_TAG;
  const fallbacks = group.filter(isFallback);
  const fallbackSet = new Set(fallbacks);
  const block = (label: string, v: Element) => `\n${label}:\n\n${copies.get(v)!.raw}\n`;
  const names = fallbacks.map(languageLabel).join(', ');
  const tsFirst = group[0].attribs['data-lang'] === DEFAULT_LANGUAGE;
  const typescript = LANGUAGE_LABEL.get(DEFAULT_LANGUAGE) ?? DEFAULT_LANGUAGE;
  const blocks: string[] = [];
  for (const v of group) {
    if (!fallbackSet.has(v)) {
      const label = tsFirst && v === group[0] && fallbacks.length
        ? `${languageLabel(v)} (also shown for ${names})`
        : languageLabel(v);
      blocks.push(block(label, v));
    } else if (!tsFirst && v === fallbacks[0]) {
      blocks.push(block(`${typescript} (shown for ${names})`, v));
    }
  }
  return blocks.join('\n');
}

/** Plain text of a subtree, with links and code rendered as Markdown. */
function inline(el: Element): string {
  return children(el).replace(/\s+/g, ' ').trim();
}

/**
 * Lowercase extensions that mark a `/v2/` target as a file rather than a page. Case-sensitive, so PascalCase type
 * IDs such as `…stepfunctions.Map` stay pages.
 */
const API_ASSET_EXTENSION = /\.(?:txt|json|xml|png|svg|jpe?g|gif|webp|css|js|map|ico|pdf|zip)$/;

/**
 * Make a root-relative site target absolute against the transform's site URL (DOCS_SITE_URL by default);
 * pages get their .html route; return anything else unchanged.
 */
function publishedPageHref(href: string): string {
  const [, path, suffix = ''] = /^([^?#]*)(.*)$/.exec(href)!;
  const base = siteBase();
  const publicBase = new URL(publishedSiteUrl).pathname;
  const prefix = [base, publicBase]
    .filter((candidate) => path.startsWith(candidate))
    .sort((a, b) => b.length - a.length)[0];
  let sitePath = prefix ? `/${path.slice(prefix.length)}` : path;
  const isRootRelative = sitePath.startsWith('/') && !sitePath.startsWith('//');
  if (!isRootRelative || /[\s\\]/.test(sitePath)) {
    return href;
  }

  // A `.md` target names a page by its source file; link the rendered page, which every target has.
  if (sitePath.endsWith('.md')) {
    sitePath = sitePath.slice(0, -3);
  }
  // Generated API pages may end in a dotted segment (`aws-cdk-lib.pipelines`, `…stepfunctions.Map`) that looks like
  // a file extension; anywhere else any extension, in either case, marks a file rather than a page.
  const isApiPage = sitePath.startsWith(API_ROOT) && !API_ASSET_EXTENSION.test(sitePath);
  const isPage = isApiPage
    || (!sitePath.endsWith('/') && !/\.[a-z0-9]+$/i.test(sitePath));
  const relative = isPage && !sitePath.endsWith('.html')
    ? pageHref(sitePath).slice(base.length)
    : sitePath.replace(/^\/+/, '');
  return `${new URL(relative, publishedSiteUrl).href}${suffix}`;
}

/**
 * Percent-encode what would end a Markdown link destination early (parentheses) or split a table cell (a pipe).
 * Unlike a backslash escape, the result is still a working URL when copied out of the raw Markdown.
 */
function escapeDestination(url: string): string {
  return url.replace(/[()|]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Undo CommonMark punctuation escapes in a Markdown link destination. */
function unescapeMarkdownHref(href: string): string {
  return href.replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

/** Rewrite Markdown link targets while leaving standalone code spans unchanged. */
function rewriteMarkdownLinks(text: string): string {
  // A code span may wrap lines but never crosses a blank line, so a stray backtick cannot pair with a code span
  // paragraphs later and hide the links in between.
  const linkOrCode = /(?<![`\\])(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)|\[((?:\\.|[^\\\]\n])+)\]\(([^\s)]+)\)/g;
  return text.replace(linkOrCode, (match, delimiter: string, label: string, href: string) => {
    if (delimiter) {
      return match;
    }
    const unescaped = unescapeMarkdownHref(href);
    const published = publishedPageHref(unescaped);
    return published === unescaped ? match : `[${label}](${escapeDestination(published)})`;
  });
}

function render(node: Node): string {
  if (isText(node)) {
    return rewriteMarkdownLinks(node.data);
  }
  if (!isElement(node)) {
    return '';
  }
  const el = node;
  const cls = classes(el);
  const tag = el.name.toLowerCase();
  if (tag === 'table' && cls.has('type-metadata')) {
    return renderMetadata(el);
  }
  if (!KNOWN_TAGS.has(tag)) {
    return literalTag(el);
  }

  // Language variants: the first of each group renders the whole group; the others are rendered with it.
  if (cls.has('lang-variant')) {
    return startsVariantGroup(el) ? renderVariantGroup(variantGroup(el)) : '';
  }
  if (tag === 'languagetabs') {
    return `\n${children(el)}\n`;
  }

  // Chrome with nothing to say in text.
  if (cls.has('type-breadcrumb') || cls.has('member-permalink') || tag === 'badge' || 'hidden' in el.attribs) {
    return '';
  }

  if (cls.has('inheritance-chain')) {
    return renderInheritance(el);
  }
  if (cls.has('type-header-row')) {
    return renderHeaderRow(el);
  }
  if (cls.has('member-row')) {
    return renderMemberRow(el);
  }
  if (cls.has('member-signature')) {
    return `\`${textOf(el)}\``;
  }
  if (cls.has('type-list')) {
    // Each entry's link is split across text and `<code>` nodes, so no single text run holds a whole link. Render
    // the entries first, then rewrite the finished Markdown, where `[`Name`](/path)` is one piece again.
    return `\n${rewriteMarkdownLinks(children(el))}\n`;
  }

  switch (tag) {
    case 'a': {
      const text = inline(el);
      const href = el.attribs.href;
      return href && !href.startsWith('#') ? `[${text}](${escapeDestination(publishedPageHref(href))})` : text;
    }
    case 'code':
      return `\`${textOf(el)}\``;
    case 'br':
      return ' ';
    case 'summary':
      return '';
    case 'li':
      return `- ${inline(el)}\n`;
    case 'dt':
      return `- ${inline(el)}: `;
    case 'dd':
      return `${inline(el)}\n`;
    case 'p':
    case 'ul':
    case 'ol':
    case 'dl':
    case 'div':
    case 'details':
    case 'nav':
    case 'section':
      return `\n${children(el)}\n`;
    default:
      return children(el);
  }
}

/** Text content only — no Markdown link syntax — for code spans. */
function textOf(el: Element): string {
  return DomUtils.textContent(el).replace(/\s+/g, ' ').trim();
}

const NAMED_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** The character references docgen's prose escaping emits, plus numeric ones generally. */
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, ref: string) => {
    if (ref[0] === '#') {
      return String.fromCodePoint(ref[1].toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : Number(ref.slice(1)));
    }
    return NAMED_ENTITIES[ref.toLowerCase()] ?? m;
  });
}

/** True when `<inner>` opens or closes one of the `KNOWN_TAGS`. */
function isKnownTag(inner: string): boolean {
  const name = inner.replace(/^\//, '').split(/[\s/]/)[0].toLowerCase();
  return KNOWN_TAGS.has(name);
}

/**
 * Tags that may reach the parser from any page. Anything else was documentation text that happened to look like a
 * tag. The generated `type-metadata` table enters through its own pass in `protectCode`; adding table tags here would
 * expose README tables and generics to the parser.
 */
const KNOWN_TAGS = new Set([
  'a', 'br', 'code', 'dd', 'details', 'div', 'dl', 'dt', 'li', 'nav', 'ol', 'p', 'section', 'span', 'summary', 'ul',
  'wbr', 'languagetabs', 'badge',
]);

/** Put an unrecognized tag back the way the author wrote it (`<REGION>`, `<CloudFront distribution ID>`). */
function literalTag(el: Element): string {
  const attrs = Object.entries(el.attribs).map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${v}"`)).join('');
  return `<${el.name}${attrs}>${children(el)}`;
}

/**
 * The type page's chip row: the kind, the Abstract chip for an abstract class, and the stability, joined so the twin
 * names each. A chip that is a link, as the experimental stability chip is, keeps its target like every other
 * cross-page link in the twin. The row's
 * other children are empty mount points the theme teleports its buttons into, which have no text and no twin.
 */
function renderHeaderRow(el: Element): string {
  const chips = DomUtils.findAll((n) => classes(n).has('type-chip'), el.children)
    .map((chip) => render(chip).replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0);
  return chips.length > 0 ? `\n${chips.join(' · ')}\n` : '';
}

/** Type hierarchy `<nav>`: one line for the chain above the type, one per relation row (implements, …). */
function renderInheritance(el: Element): string {
  const lines: string[] = [];
  for (const child of el.children) {
    if (!isElement(child)) continue;
    const cls = classes(child);
    // Entries shown without opening the row's disclosure keep their cross-page link (a same-page `#…` link renders
    // as text like everywhere else in the twin); entries folded inside `.chain-more` render as text, except in the
    // `obtainable from` row, whose deep links to factories are the point of the row. The usage rows fold to text:
    // linking the folded entries triples the twin on the pages with the biggest rows, tens of kilobytes of URLs
    // ahead of the API surface the twin exists to carry. Measured in the SEO ADR.
    const linkFolded = child.attribs.id === SECTION_ANCHORS.obtainableFrom;
    const folded = (n: Element): boolean => {
      for (let p = DomUtils.getParent(n); p && p !== child; p = DomUtils.getParent(p)) {
        if (isElement(p) && classes(p).has('chain-more')) return true;
      }
      return false;
    };
    const items = () => DomUtils.findAll((n) => classes(n).has('chain-item'), child.children)
      .map((n) => (folded(n) && !linkFolded ? inline(n) : render(n).replace(/\s+/g, ' ').trim()));
    if (cls.has('chain-line')) {
      // The line always holds the type itself; only a real ancestor makes it an `Extends:` relation.
      const chain = items();
      if (chain.length > 1) lines.push(`Extends: ${chain.join(' › ')}`);
    } else if (cls.has('chain-row')) {
      const label = DomUtils.findOne((n) => classes(n).has('chain-label'), child.children);
      lines.push(`${label ? `${capitalize(textOf(label))}: ` : ''}${items().join(', ')}`);
    }
  }
  return `\n${lines.join('  \n')}\n`;
}

/** Type metadata `<table>`: one bullet per row header/value pair. */
function renderMetadata(el: Element): string {
  const rows = DomUtils.findAll((n) => n.name.toLowerCase() === 'tr', el.children);
  const lines = rows.flatMap((row) => {
    const label = DomUtils.findOne((n) => n.name.toLowerCase() === 'th', row.children);
    const value = DomUtils.findOne((n) => n.name.toLowerCase() === 'td', row.children);
    return label && value ? [`- ${inline(label)}: ${inline(value)}`] : [];
  });
  return `\n${lines.join('\n')}\n`;
}

/**
 * One member (property, prop, method, …): a bullet with the name, type or signature and default, the summary on
 * the same line, and any longer description or disclosure content indented beneath it.
 */
function renderMemberRow(el: Element): string {
  const line = DomUtils.findOne((n) => classes(n).has('member-line'), el.children);
  const summary = DomUtils.findOne((n) => classes(n).has('member-summary'), el.children);
  const rest = el.children.filter((n) => n !== line && n !== summary);

  // The bullet carries the canonical name and type only: the first variant, as docgen emits it. That is TypeScript
  // when it is enabled, and otherwise the first enabled language, so a build without TypeScript still has a head.
  const variants = line ? DomUtils.findAll(isVariant, line.children) : [];
  const head = line ? renderMemberLine(line, variants[0]) : '';
  const summaryText = summary ? inline(summary) : '';
  // Restore fences before indenting so every line of a block — content and closer, not just the opener — sits
  // under the bullet; an opener indented alone would leave the closer starting a fence of its own.
  const body = restoreProtected(rest.map((n) => render(n)).join('')).trim();
  const indented = body ? `\n${body.split('\n').map((l) => (l ? `  ${l}` : '')).join('\n')}\n` : '';
  return `- ${head}${summaryText ? ` — ${summaryText}` : ''}\n${indented}`;
}

/**
 * The bullet head of a member line: name and type (or signature) from `variant` when the line has per-language
 * variants, flags and default from the line itself.
 */
function renderMemberLine(line: Element, variant?: Element): string {
  const parts: string[] = [];
  const scope = variant ? variant.children : line.children;
  // Flags and defaults sit outside the variants; a lookup must not pick them up from another language's copy.
  const shared = line.children.filter((n) => !isVariant(n));
  const find = (cls: string) =>
    DomUtils.findOne((n) => classes(n).has(cls), scope) ?? DomUtils.findOne((n) => classes(n).has(cls), shared);
  const name = find('member-name');
  const signature = find('member-signature');
  const type = find('member-type');
  const def = find('member-default');
  const flagOf = (n: Element) => classes(n).has('member-required') || classes(n).has('member-static');
  const flags = [...DomUtils.findAll(flagOf, scope), ...(variant ? DomUtils.findAll(flagOf, shared) : [])];
  if (signature) {
    parts.push(`\`${textOf(signature)}\``);
  } else if (name) {
    parts.push(`\`${textOf(name)}\``);
    // A TypeScript head keeps its type links. Another language's type is a code span, so a generic such as
    // `List<String>` does not read as a tag.
    const tsHead = !variant || variant.attribs['data-lang'] === DEFAULT_LANGUAGE;
    if (type) parts.push(tsHead ? `: ${inline(type)}` : `: \`${textOf(type)}\``);
  }
  for (const flag of flags) parts.push(` (${textOf(flag)})`);
  // The visible default is elided for long values; `title` carries the whole thing.
  if (def) parts.push(` ${def.attribs.title ? `= ${def.attribs.title}` : textOf(def)}`);
  return parts.join('');
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
