/**
 * The changes a conversation's runs left (`changesLeftIn`), for its rows (`TimelineChangesLeftCtx`):
 * read by what they are, so an entry that leaves no new change hands the rows the set they hold.
 */
import { changesLeftIn, type ZeropsTimelineEntry } from "@t3tools/client-runtime/zerops/model";
import { useMemo } from "react";

export function useChangesLeft(entries: ReadonlyArray<ZeropsTimelineEntry>): ReadonlySet<string> {
  const key = useMemo(() => [...changesLeftIn(entries)].join("\n"), [entries]);
  return useMemo(() => new Set(key === "" ? [] : key.split("\n")), [key]);
}
