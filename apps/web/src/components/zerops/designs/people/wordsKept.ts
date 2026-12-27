/**
 * Nobody's words are lost without a line saying so. The words a person typed on this canvas are
 * remembered (by element, in the text they wrote) until someone else's change to the same screen
 * comes; any of those words it changes or takes away is said once, with who did it where that is
 * known. History takes their change back, as it does any.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

/**
 * What a person's own change typed in each element: the words it added (the stretch between what
 * stayed the same before and after), in the text they made.
 */
export type OwnWords = ReadonlyMap<NodeId, string>;

const wordsOf = (tree: ScreenTree, node: NodeId) => {
  const found = tree.nodes.get(node);
  return found?.typable ? (found.text ?? null) : null;
};

/** The stretch of `after` that `before` does not have, between their common start and end. */
function typedIn(before: string, after: string): string {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start])
    start += 1;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  return after.slice(start, after.length - end);
}

/** The words a person's own change typed, by element. */
function wordsSet(before: ScreenTree | null, after: ScreenTree): OwnWords {
  const set = new Map<NodeId, string>();
  const followed = before === null ? null : followNodes(after, before, [...after.nodes.keys()]);
  for (const id of after.nodes.keys()) {
    const words = wordsOf(after, id);
    if (words === null) continue;
    const was = followed?.get(id);
    const prior = was === undefined || before === null ? "" : (wordsOf(before, was) ?? "");
    const typed = typedIn(prior, words).trim();
    if (typed !== "") set.set(id, typed);
  }
  return set;
}

/** What an element is, in a person's words, for the line. */
function kindOf(tree: ScreenTree, node: NodeId): string {
  return kindOfTag(tree.nodes.get(node)?.tag ?? "");
}

/** What an element with this tag is, in a person's words. */
export function kindOfTag(tag: string): string {
  if (/^h[1-6]$/u.test(tag)) return "heading";
  if (tag === "p") return "paragraph";
  if (tag === "a" || tag === "button" || tag.startsWith("x-")) return "button";
  return "text";
}

/**
 * Of the person's words, those someone else's change took over or away; and the rest, still
 * standing, named as the new text names them.
 */
export function wordsTakenOver(
  mine: ScreenTree,
  own: OwnWords,
  theirs: ScreenTree,
  /** What the screen is called among the design's others. */
  screen: string,
): {
  readonly taken: ReadonlyArray<{
    readonly what: string;
    readonly gone: boolean;
    /** The element the words were typed into, by its id. */
    readonly id: string;
  }>;
  readonly kept: OwnWords;
} {
  const followed = followNodes(mine, theirs, [...own.keys()]);
  const taken: Array<{ what: string; gone: boolean; id: string }> = [];
  const kept = new Map<NodeId, string>();
  for (const [node, typed] of own) {
    const what = `${screen}'s ${kindOf(mine, node)}`;
    const now = followed.get(node);
    const words = now === undefined ? null : wordsOf(theirs, now);
    if (now === undefined) taken.push({ what, gone: true, id: node });
    else if (words === null || !words.includes(typed)) taken.push({ what, gone: false, id: node });
    else kept.set(now, typed);
  }
  return { taken, kept };
}

/**
 * The words that are the person's after a change of their own made `text`: those they typed now, and
 * of those they typed before (in `before.text`) the ones they did not take back themselves.
 */
export function wordsAfterOwn(
  before: { readonly text: string; readonly words: OwnWords } | undefined,
  prior: string | null,
  text: string,
): OwnWords {
  const now = readScreen(text);
  const kept =
    before === undefined || before.words.size === 0
      ? []
      : wordsTakenOver(readScreen(before.text), before.words, now, "").kept;
  return new Map([...kept, ...wordsSet(prior === null ? null : readScreen(prior), now)]);
}

/** The line that says it: who, what, and where the person's own words still are. */
export function wordsTakenLine(
  who: string | null,
  taken: ReadonlyArray<{ readonly what: string; readonly gone: boolean }>,
): string | null {
  const first = taken[0];
  if (!first) return null;
  const someone = who ?? "Someone";
  const what =
    taken.length === 1
      ? first.gone
        ? `took away ${first.what}, with your words in it`
        : `wrote over your words in ${first.what}`
      : `changed your words in ${taken.length} places`;
  return `${someone} ${what}. History takes theirs back.`;
}
