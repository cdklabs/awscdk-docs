// The code blocks under any h2 with id `import` (docgen's type-page Import section) reach Vue as one `v-html` string
// per block instead of markup.
// Vue never folds content inside a component slot (`<LanguageTabs>`) into a static string, so each highlighted token
// would otherwise become a render call in the page's client and server bundles, and bundling those calls is most of
// what the section costs a shard build. The served HTML stays the same: the string is the markup as Vue's server
// renderer would print it.
//
// Its own module, like `page-frame-rule`, so a unit test can render a page through it directly.
import type { MarkdownRenderer } from "vitepress";
import { parse } from "vue/compiler-sfc";
import { ssrInterpolate, ssrRenderAttrs } from "vue/server-renderer";

/** Ids of the h2 sections whose code blocks are emitted as static strings. */
const STATIC_SECTIONS: ReadonlySet<string> = new Set(["import"]);

// Vue template AST node types (`NodeTypes` in @vue/compiler-core, which `vue` does not re-export).
const ELEMENT = 1;
const TEXT = 2;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;

/** HTML elements without a closing tag, which the printer would get wrong. */
const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr",
]);

interface TemplateNode {
  readonly type: number;
  readonly tag?: string;
  readonly content?: string;
  readonly props?: readonly { readonly type: number; readonly name: string; readonly value?: { readonly content: string } }[];
  readonly children?: readonly TemplateNode[];
}

/** Register the rule: mark the fences of the static sections, then print each marked fence as a `v-html` element. */
export function staticCodeBlocks(md: MarkdownRenderer): void {
  // After markdown-it-anchor's core rule, so headings carry their ids.
  md.core.ruler.push("static_code_blocks", (state) => {
    let inside = false;
    for (const token of state.tokens) {
      if (token.type === "heading_open") {
        inside = token.tag === "h2" && STATIC_SECTIONS.has(token.attrGet("id") ?? "");
      } else if (inside && token.type === "fence") {
        token.meta = { ...token.meta, staticHtml: true };
      }
    }
  });
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const html = fence(tokens, idx, options, env, self);
    return tokens[idx].meta?.staticHtml ? staticElement(html) : html;
  };
}

/**
 * One fence's markup (VitePress's `<div class="language-…">` wrapper around the highlighted `<pre>`) as the same
 * outer element with its children in `v-html`. The children are printed through Vue's own parser and attribute and
 * text escaping, so the server-rendered HTML matches what Vue prints for the markup itself (style with a trailing
 * `;`, `'` as `&#39;`, `v-pre` consumed). Markup the printer cannot reproduce is returned as is.
 */
export function staticElement(html: string): string {
  const root = parse(`<template>${html}</template>`, { sourceMap: false }).descriptor.template?.ast as
    | TemplateNode
    | undefined;
  const nodes = root?.children ?? [];
  const outer = nodes[0];
  if (nodes.length !== 1 || !printable(outer) || !outer.props?.every((p) => p.type === ATTRIBUTE)) {
    return html;
  }
  // `&` and `'` are escaped in the JavaScript string, so the single-quoted attribute holds neither: Vue decodes
  // character references in attribute values, which would otherwise rewrite the markup before it reaches v-html.
  const inner = JSON.stringify(printChildren(outer)).replace(/&/g, "\\u0026").replace(/'/g, "\\u0027");
  return `<${outer.tag}${printAttrs(outer)} v-html='${inner}'></${outer.tag}>`;
}

/**
 * Whether the printer below reproduces the node: text, and elements with a closing tag whose props are plain
 * attributes or `v-pre`. Anything else (a comment, an interpolation, a binding, a `<br>` from `:line-numbers`) keeps
 * the fence as markup.
 */
function printable(node: TemplateNode): boolean {
  if (node.type === TEXT) {
    return true;
  }
  return node.type === ELEMENT
    && !VOID_ELEMENTS.has(node.tag ?? "")
    && (node.props ?? []).every((p) => p.type === ATTRIBUTE || (p.type === DIRECTIVE && p.name === "pre"))
    && (node.children ?? []).every(printable);
}

function printChildren(node: TemplateNode): string {
  return (node.children ?? []).map(printNode).join("");
}

function printNode(node: TemplateNode): string {
  return node.type === TEXT
    ? ssrInterpolate(node.content ?? "")
    : `<${node.tag}${printAttrs(node)}>${printChildren(node)}</${node.tag}>`;
}

/** Plain attributes, as Vue's server renderer prints them; directives (the `<pre>`'s `v-pre`) are dropped. */
function printAttrs(node: TemplateNode): string {
  const attrs: Record<string, unknown> = {};
  for (const prop of node.props ?? []) {
    if (prop.type === ATTRIBUTE) {
      const value = prop.value?.content ?? "";
      // Vue's compiler turns a static style into an object, and prints each declaration with a trailing `;`.
      attrs[prop.name] = prop.name === "style" ? parseStyle(value) : value;
    }
  }
  return ssrRenderAttrs(attrs);
}

/** Vue's `parseStringStyle` (@vue/shared, which `vue` does not re-export): declarations split on `;` outside parens. */
function parseStyle(css: string): Record<string, string> {
  const style: Record<string, string> = {};
  for (const item of css.replace(/\/\*[^]*?\*\//g, "").split(/;(?![^(]*\))/g)) {
    const [name, value] = item.split(/:([^]+)/);
    if (value !== undefined) {
      style[name.trim()] = value.trim();
    }
  }
  return style;
}
