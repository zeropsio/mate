/**
 * Taking back one step of a file without touching what came after it, whoever made that: a page,
 * a component, the design's list and its theme element by element and value by value (`joinFile`),
 * any other text by the span the step changed. Undo never overwrites something newer.
 */
import { joinFile, type DesignMet } from "@t3tools/shared/design/join";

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
 * `current` with the step from `before` to `after` taken back: what the step changed goes back to
 * how it was, on the file as it stands now. `met`: the very things it changed were changed again
 * since, so nothing is taken back; null where the file cannot be read as the step left it.
 */
export function takeBackStep(
  file: string,
  current: string | null,
  before: string | null,
  after: string | null,
): { readonly text: string | null } | { readonly met: ReadonlyArray<DesignMet> } | null {
  if (current === null) return after === null ? { text: before } : null;
  if (current === after) return { text: before };
  // A page the step made, drawn on since, or one somebody made where it took one away.
  if (before === null || after === null) return { met: [{ file, of: "all", label: "" }] };
  const joined = joinFile(file, after, before, current);
  if (joined === null) return revertChange(current, before, after);
  if (joined.met.length > 0) return { met: joined.met };
  // What somebody took away since stays away: a step on it finds no place, never brings it back.
  const kept = joinFile(file, after, before, current, "stand");
  if (kept !== null && kept.text !== joined.text)
    return { met: [{ file, of: "words", label: "", removal: true }] };
  return { text: joined.text };
}

/**
 * `current` with the change from `before` to `after` taken back, or null when the changed span
 * is not there as the change left it. `before` null: the change made the file; taking it back
 * answers null text only while the file is exactly as made (`{ text: null }`).
 */
function revertChange(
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
