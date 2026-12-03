/**
 * The composer's top as one stack (`composerTop`): every row that waits on the person, each in its
 * place, none ever standing in for another. A row that arrives opens its room and one that leaves
 * closes it, 200 ms on the strong ease-out, from wherever a reversed move left it; what stood
 * there at first paint is placed. A row whose card is in view in the conversation stands on the
 * picked ground, as the one a list shows does, and keeps its place and its size.
 */
import type { ComposerTopPlace } from "@t3tools/client-runtime/zerops/composer/pending";
import { createContext, type ReactNode, useEffect, useMemo, useState } from "react";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

export interface ComposerTopStackRow {
  readonly key: string;
  readonly place: ComposerTopPlace;
  /** Its card is in view in the conversation: the row is lit. */
  readonly inView: boolean;
  /** Its own form; `null` draws no row. */
  readonly node: ReactNode;
}

/**
 * The stack holds three rows or more on a phone's height: a row may drop a line that only adds
 * detail (the crew's "Waiting 52 m") so the conversation keeps its room.
 */
export const ComposerTopCrowded = createContext(false);

/** How long a row takes to close over; it is kept drawn until then. */
const LEAVE_MS = 200;

interface Entry {
  readonly key: string;
  readonly place: ComposerTopPlace;
  readonly inView: boolean;
  readonly node: ReactNode;
  readonly leaving: boolean;
  /** It came after the stack's first paint, so it opens its room. */
  readonly arrived: boolean;
}

/**
 * The rows as they stand now, merged into what stood before: a row gone stays where it was,
 * leaving, until it closed; one that comes back takes its room again from where it is.
 */
function merged(
  before: ReadonlyArray<Entry>,
  rows: ReadonlyArray<ComposerTopStackRow>,
  painted: boolean,
): ReadonlyArray<Entry> {
  const live = new Set(rows.map((row) => row.key));
  const had = new Map(before.map((entry) => [entry.key, entry]));
  const entryOf = (row: ComposerTopStackRow): Entry => ({
    ...row,
    leaving: false,
    arrived: had.get(row.key)?.arrived ?? painted,
  });
  const next: Entry[] = [];
  let at = 0;
  for (const entry of before) {
    if (!live.has(entry.key)) {
      next.push(entry.leaving ? entry : { ...entry, leaving: true });
      continue;
    }
    while (at < rows.length) {
      const row = rows[at++]!;
      next.push(entryOf(row));
      if (row.key === entry.key) break;
    }
  }
  while (at < rows.length) next.push(entryOf(rows[at++]!));
  return next;
}

export function ComposerTopStack({ rows }: { readonly rows: ReadonlyArray<ComposerTopStackRow> }) {
  const drawn = useMemo(() => rows.filter((row) => row.node !== null), [rows]);
  // The rows as last drawn, merged anew whenever new ones come: what stood at first paint is
  // placed, what comes later arrives.
  const [held, setHeld] = useState(() => ({ drawn, entries: merged([], drawn, false) }));
  let { entries } = held;
  if (held.drawn !== drawn) {
    entries = merged(held.entries, drawn, true);
    setHeld({ drawn, entries });
  }
  const leavingKeys = entries
    .filter((entry) => entry.leaving)
    .map((entry) => entry.key)
    .join("\n");
  useEffect(() => {
    if (leavingKeys === "") return;
    const timer = setTimeout(() => {
      setHeld((was) => ({ ...was, entries: was.entries.filter((entry) => !entry.leaving) }));
    }, LEAVE_MS + 40);
    return () => clearTimeout(timer);
  }, [leavingKeys]);
  const crowded = useIsMobile() && drawn.length >= 3;
  if (entries.length === 0) return null;
  return (
    <ComposerTopCrowded value={crowded}>
      <div className="flex flex-col" data-composer-top-stack="">
        {entries.map((entry) => (
          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out-strong *:min-h-0 *:overflow-hidden motion-reduce:transition-opacity motion-reduce:duration-150",
              entry.leaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
              entry.arrived && "starting:grid-rows-[0fr] starting:opacity-0",
            )}
            data-composer-top-row={entry.place}
            inert={entry.leaving}
            key={entry.key}
          >
            <div
              className="transition-colors duration-200 ease-out-strong data-in-view:bg-item-picked motion-reduce:transition-none"
              data-in-view={entry.inView ? "" : undefined}
            >
              {entry.node}
            </div>
          </div>
        ))}
      </div>
    </ComposerTopCrowded>
  );
}
