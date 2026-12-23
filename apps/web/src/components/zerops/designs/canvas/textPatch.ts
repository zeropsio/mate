/**
 * Taking back one change of a file without touching what came after it: the change is the span
 * that differs between its two texts, found again in today's text by its own words and a little
 * of what stood around them. When that span has been changed since, there is no answer: undo
 * never overwrites something newer.
 */

/** How much of the unchanged text on each side finds the span again. */
const CONTEXT = 24;

interface Span {
  readonly at: number;
  readonly removed: string;
  readonly added: string;
}

/** The one span that differs: common start and end taken off. */
function differingSpan(before: string, after: string): Span {
  let start = 0;
  const shortest = Math.min(before.length, after.length);
  while (start < shortest && before.charCodeAt(start) === after.charCodeAt(start)) start += 1;
  let end = 0;
  while (
    end < shortest - start &&
    before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  ) {
    end += 1;
  }
  return {
    at: start,
    removed: before.slice(start, before.length - end),
    added: after.slice(start, after.length - end),
  };
}

/**
 * `current` with the change from `before` to `after` taken back, or null when the changed span
 * is not there as the change left it. `before` null: the change made the file; taking it back
 * answers null text only while the file is exactly as made (`{ text: null }`).
 */
export function revertChange(
  current: string,
  before: string | null,
  after: string | null,
): { readonly text: string | null } | null {
  if (after === null) return before === null ? { text: current } : null;
  if (before === null) return current === after ? { text: null } : null;
  if (current === after) return { text: before };
  const span = differingSpan(before, after);
  const lead = after.slice(Math.max(0, span.at - CONTEXT), span.at);
  const trail = after.slice(span.at + span.added.length, span.at + span.added.length + CONTEXT);
  const needle = lead + span.added + trail;
  if (needle === "") return null;
  // The occurrence nearest the change's own place: later edits shift it, rarely far.
  let best = -1;
  for (let from = current.indexOf(needle); from !== -1; from = current.indexOf(needle, from + 1)) {
    if (
      best === -1 ||
      Math.abs(from + lead.length - span.at) < Math.abs(best + lead.length - span.at)
    ) {
      best = from;
    }
  }
  if (best === -1) return null;
  const at = best + lead.length;
  return { text: current.slice(0, at) + span.removed + current.slice(at + span.added.length) };
}
