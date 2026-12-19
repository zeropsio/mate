import type { ClipboardEvent, ComponentProps } from "react";

import { cn } from "~/lib/utils";

/**
 * Truncates in the middle, the way Finder does, for strings that carry meaning at both ends:
 * branch names, paths, worktree names, shas. A tail-cut `fix/cache-main-20260918-180825` loses
 * the date that tells two branches apart; a path loses its file name.
 *
 * CSS has no middle ellipsis, so the string is split into a head that truncates and a tail
 * that does not. No measuring and no observers, so it costs the same as `truncate` in a long
 * list and works inside `content-visibility` skipping. Both halves are real text: selection
 * and copy give the whole string, and a screen reader reads it through.
 */
export function MiddleTruncate({
  value,
  tail,
  showTitle = true,
  className,
  ...props
}: Omit<ComponentProps<"span">, "children"> & {
  value: string;
  /** Characters kept at the end. Defaults to the last path segment, capped, or 10. */
  tail?: number;
  /** The full value on hover. Off where a tooltip already carries it. */
  showTitle?: boolean;
}) {
  const split = splitForMiddleTruncate(value, tail);
  return (
    <span
      onCopy={(event) => copyValueSlice(event, value)}
      {...(showTitle ? { title: value } : {})}
      className={cn("inline-flex min-w-0 max-w-full overflow-hidden whitespace-nowrap", className)}
      {...props}
    >
      {split ? (
        <>
          <span className="min-w-0 truncate">{split.head}</span>
          <span className="shrink-0">{split.tail}</span>
        </>
      ) : (
        <span className="min-w-0 truncate">{value}</span>
      )}
    </span>
  );
}

/**
 * The head and tail are flex items, so Chromium copies a line break between them, and their
 * edge spaces are no-break spaces. A selection wholly inside the value copies that slice of
 * the value itself. The rendered text is the value char for char (`kept` swaps one unit for
 * one), so a boundary's text offset is its offset in the value.
 */
function copyValueSlice(event: ClipboardEvent<HTMLElement>, value: string) {
  const root = event.currentTarget;
  const selection = root.ownerDocument.getSelection();
  if (selection?.rangeCount !== 1) return;
  const range = selection.getRangeAt(0);
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return;
  const offsetOf = (node: Node, offset: number) => {
    const before = root.ownerDocument.createRange();
    before.selectNodeContents(root);
    before.setEnd(node, offset);
    return before.toString().length;
  };
  const text = value.slice(
    offsetOf(range.startContainer, range.startOffset),
    offsetOf(range.endContainer, range.endOffset),
  );
  if (!text) return;
  event.clipboardData.setData("text/plain", text);
  event.preventDefault();
}

const DEFAULT_TAIL = 10;
const MAX_SEGMENT_TAIL = 16;

/**
 * Where to cut. A path keeps its last segment when that is short enough to be the useful
 * part; anything else keeps a fixed count. Nothing is split when the tail would be most of
 * the string, since then the head could never show enough to be worth an ellipsis.
 */
function splitForMiddleTruncate(
  value: string,
  tail?: number,
): { head: string; tail: string } | null {
  // Code points, not UTF-16 units: a cut inside a surrogate pair would render two broken
  // glyphs where an emoji or a CJK extension character used to be.
  const chars = Array.from(value);
  let keep = tail ?? DEFAULT_TAIL;
  if (tail === undefined) {
    const slash = chars.lastIndexOf("/");
    if (slash > 0 && slash < chars.length - 1) {
      const segment = chars.length - slash - 1;
      keep = segment <= MAX_SEGMENT_TAIL ? segment : DEFAULT_TAIL;
    }
  }
  if (keep <= 0 || chars.length <= keep + 4) return null;
  const cut = chars.length - keep;
  // Each half is its own flex item, whose edge drops a plain space: "go out" would read "goout".
  const kept = (text: string) => text.replace(/^ | $/gu, NBSP);
  return { head: kept(chars.slice(0, cut).join("")), tail: kept(chars.slice(cut).join("")) };
}

const NBSP = "\u00a0";
