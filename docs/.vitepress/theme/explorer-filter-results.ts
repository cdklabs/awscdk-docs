// How the Explorer's list views match, group and rank rows while the reader types. Pure: the views hand in their
// groups (a service, a framework module, a package's module) with their rows and read back the ranked result.

/** A row a group offers to the filter. */
export interface ResultRow {
  /** The full, owner-qualified name (`ObjectCreated.Bucket`), which the words are matched against. */
  readonly name: string;
  readonly deprecated?: boolean;
  /** Whether the filter settings show the row. A match they hide is counted, not shown. */
  readonly kept: boolean;
  /** The row's filter facts (`rowFact`), so a hidden match can say which settings hide it. */
  readonly fact: string;
}

export interface ResultGroup<R extends ResultRow> {
  /** The name the view shows for the group (`S3 Express`, `aws_s3_assets`). */
  readonly name: string;
  /** Other names the group answers to: a Framework module's id under its label (`assertions` under `Testing`). */
  readonly aliases?: readonly string[];
  readonly rows: readonly R[];
}

/** One group of the result: its rows ranked, and why the group sits where it does (1 is first). */
interface RankedGroup<R extends ResultRow> {
  readonly name: string;
  readonly rows: R[];
  readonly rank: 1 | 2 | 3 | 4;
}

interface FilterResult<R extends ResultRow> {
  readonly groups: RankedGroup<R>[];
  /** The rows shown. */
  readonly shown: number;
  /** The matching rows the filter settings hide. */
  readonly hidden: number;
  /** The filter facts of those rows, for `Show all` (`showAllSettings`). */
  readonly hiddenFacts: ReadonlySet<string>;
}

// One collator for every comparison: `localeCompare` with options builds one per call.
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
const compare = (a: string, b: string): number => collator.compare(a, b);

// Row names repeat on every keystroke and every chunk landing; their lowercase forms are kept.
const lowered = new Map<string, string>();
function lowerName(name: string): string {
  let value = lowered.get(name);
  if (value === undefined) {
    value = name.toLowerCase();
    lowered.set(name, value);
  }
  return value;
}

/** The words of the filter text: lowercased, split at spaces. */
export function filterWords(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * A group name's parts: lowercased, a leading `interfaces.` and then a leading `aws_` or `aws-` dropped, split at
 * spaces, `_`, `.` and `-`. So a Packages module `interfaces.aws_s3` has the parts `s3`, like `aws_s3`.
 */
export function groupNameParts(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/^interfaces\./, '')
    .replace(/^aws[_-]/, '')
    .split(/[\s_.-]+/)
    .filter(Boolean);
}

/**
 * Words that name a structural submodule in the Packages view (`interfaces.aws_s3`, `aws_s3.mixins`, a bare `mixins`
 * module, `aws_events`): there they name no group, or hundreds of modules would match. The Services and Framework
 * views have no such modules, so there `events` still names the Events service.
 */
export const STRUCTURAL_WORDS: ReadonlySet<string> = new Set(['interfaces', 'mixins', 'events']);
const NO_WORDS: ReadonlySet<string> = new Set();

/**
 * A typed word or a module's name as the filter reads it: lowercased, `-` read as `_`, a leading `aws_` dropped. So
 * `s3`, `aws-s3`, `aws_s3` and `AWS-S3` all read `s3`, and `aws-codestar-alpha` reads `codestar_alpha`.
 */
export function readName(text: string): string {
  return text.toLowerCase().replace(/-/g, '_').replace(/^aws_/, '');
}

/** The words a group name answers to: its whole lowercased name (`aws_s3`, `interfaces.aws_s3`) and its first part. */
function nameKeys(name: string): string[] {
  return [name.toLowerCase(), groupNameParts(name)[0]].filter((key): key is string => !!key);
}

/** A group's short name (`readName`: `s3` for `aws_s3` and `S3`) and the first word of it (`s3` for `S3 Express`). */
function shortKeys(name: string): string[] {
  const short = readName(name);
  return [short, short.split(/\s+/)[0]].filter((key): key is string => !!key);
}

/**
 * Whether one of the named words names a group by this name: its whole name or its first part, as typed or read. A
 * group whose own name is in `excluded` (a bare `events` module in Packages) is never named by a reading.
 */
export function namesGroup(name: string, named: ReadonlySet<string>, excluded: ReadonlySet<string> = NO_WORDS): boolean {
  if (nameKeys(name).some((key) => named.has(key))) return true;
  if (excluded.has(name.toLowerCase())) return false;
  const read = readings(named);
  return shortKeys(name).some((key) => read.has(key));
}

/** The readings (`readName`) of the named words. */
function readings(named: ReadonlySet<string>): Set<string> {
  return new Set([...named].map(readName));
}

/**
 * The words that name a group of the view: its whole name (`s3` for `S3`) or the first part of it (`S3 Express`),
 * or a word whose reading (`readName`) is the group's short name or its first word, so `aws-s3` names `aws_s3` and
 * the `S3` service. A word in `excluded` names no group (the Packages view passes `STRUCTURAL_WORDS`).
 */
export function groupWords(
  words: readonly string[],
  groupNames: readonly string[],
  excluded: ReadonlySet<string> = NO_WORDS,
): Set<string> {
  const keys = new Set(groupNames.flatMap(nameKeys));
  // A group whose own name is structural (a bare `mixins` module) is not named by a reading either.
  const short = new Set(groupNames.filter((name) => !excluded.has(name.toLowerCase())).flatMap(shortKeys));
  return new Set(words.filter((word) => (keys.has(word) || short.has(readName(word))) && !excluded.has(word)));
}

function groupRank(
  names: readonly string[],
  named: ReadonlySet<string>,
  holdsExact: boolean,
  excluded: ReadonlySet<string>,
): 1 | 2 | 3 | 4 {
  const read = readings(named);
  // A group whose own name is structural is not ranked by a reading either (`namesGroup`).
  const reads = (name: string, key: string) => !excluded.has(name.toLowerCase()) && read.has(key);
  const whole = (name: string) => {
    const parts = groupNameParts(name);
    return named.has(name.toLowerCase()) || (parts.length === 1 && named.has(parts[0])) || reads(name, readName(name));
  };
  if (names.some(whole)) return 1;
  const first = (name: string) => named.has(groupNameParts(name)[0] ?? '') || reads(name, shortKeys(name)[1] ?? '');
  if (names.some(first)) return 2;
  return holdsExact ? 3 : 4;
}

/**
 * Match, group and rank the rows of a view. With name words (words that name no group), a row matches when its full
 * name holds every name word, in any group. With group words only, every row of a group a word names matches, and
 * elsewhere a row matches when its name holds every word. Rows rank not deprecated first, then the exact name, then
 * names that start with the first name word, then the rest, each part A to Z. Groups rank by a group word that is
 * their whole name, then by one that is their first part, then by holding an exact name, then the rest, A to Z.
 * The Framework and Packages results (`rankedListView`) re-sort each group's rows in level order (`levelRank`),
 * deprecated rows last, and a Services result keeps the list's order, so this row rank decides only which rows match,
 * not the order they show in.
 */
export function rankResults<R extends ResultRow>(
  text: string,
  groups: readonly ResultGroup<R>[],
  /**
   * The group words of the whole view (`groupWords`), when `groups` is only part of it: the words that name any
   * group of the view, not only one of these.
   */
  viewGroupWords?: ReadonlySet<string>,
  /**
   * Words that name no group here (`STRUCTURAL_WORDS` in the Packages view), and the group names no reading names;
   * pass it with `viewGroupWords` too.
   */
  excluded: ReadonlySet<string> = NO_WORDS,
): FilterResult<R> {
  const words = filterWords(text);
  if (words.length === 0) return { groups: [], shown: 0, hidden: 0, hiddenFacts: new Set() };
  const named = viewGroupWords
    ? new Set(words.filter((word) => viewGroupWords.has(word)))
    : groupWords(words, groups.flatMap((group) => [group.name, ...(group.aliases ?? [])]), excluded);
  const nameWords = words.filter((word) => !named.has(word));
  const exact = (nameWords.length > 0 ? nameWords : words).join('');
  const first = nameWords[0] ?? words[0];
  const holdsAll = (name: string, list: readonly string[]) => list.every((word) => name.includes(word));
  const lower = (row: R): string => lowerName(row.name);
  const rowRank = (row: R): number => {
    const name = lower(row);
    const order = name === exact ? 0 : name.startsWith(first) ? 1 : 2;
    return (row.deprecated ? 3 : 0) + order;
  };

  let shown = 0;
  let hidden = 0;
  const hiddenFacts = new Set<string>();
  const ranked: RankedGroup<R>[] = [];
  for (const group of groups) {
    const names = [group.name, ...(group.aliases ?? [])];
    const groupNamed = names.some((name) => namesGroup(name, named, excluded));
    const matches = group.rows.filter((row) => {
      const name = lower(row);
      if (nameWords.length > 0) return holdsAll(name, nameWords);
      return groupNamed || holdsAll(name, words);
    });
    const kept = matches.filter((row) => row.kept);
    hidden += matches.length - kept.length;
    for (const row of matches) if (!row.kept) hiddenFacts.add(row.fact);
    if (kept.length === 0) continue;
    shown += kept.length;
    const rows = [...kept].sort((a, b) => rowRank(a) - rowRank(b) || compare(a.name, b.name));
    const holdsExact = rows.some((row) => lower(row) === exact);
    ranked.push({ name: group.name, rows, rank: groupRank(names, named, holdsExact, excluded) });
  }
  ranked.sort((a, b) => a.rank - b.rank || compare(a.name, b.name));
  return { groups: ranked, shown, hidden, hiddenFacts };
}

/** A piece of text and whether the filter matched it, for drawing `<mark>`. */
interface MarkedText {
  readonly text: string;
  readonly mark: boolean;
}

/** Split a name into the pieces some words match and the rest, case-insensitive. Overlapping matches merge. */
export function markWords(text: string, words: readonly string[]): MarkedText[] {
  const lower = text.toLowerCase();
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    if (!word) continue;
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + 1)) {
      marked.fill(true, at, at + word.length);
    }
  }
  const out: MarkedText[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last.mark === marked[i]) out[out.length - 1] = { text: last.text + text[i], mark: last.mark };
    else out.push({ text: text[i], mark: marked[i] });
  }
  return out;
}

/** The rows another view would show for the same text that this view does not, by link. */
export function moreResults(shownHere: ReadonlySet<string>, shownThere: readonly string[]): number {
  return new Set(shownThere.filter((link) => !shownHere.has(link))).size;
}
