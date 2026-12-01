/**
 * Where an ask's told line stands: in its answer's card as a record of what became of it, or on
 * its own where its box stood. In the card the card's own day goes unsaid (`answeredAtWords`).
 */
import { createContext, type ReactNode, use, useCallback } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { answeredAtWords } from "./ask.logic";

/** The time of the answer whose card the records stand in; `null` outside one. */
const AskRecordCardContext = createContext<string | null>(null);

/** The records of an answer's card, by the answer's time. */
export function AskRecordCard({ at, children }: { at: string; children: ReactNode }) {
  return <AskRecordCardContext value={at}>{children}</AskRecordCardContext>;
}

/** When a person answered, as a told line says it where it stands (`answeredAtWords`). */
export function useAnsweredAt(): (at: number) => string | null {
  const cardAt = use(AskRecordCardContext);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useCallback(
    (at: number) =>
      answeredAtWords(at, cardAt, (iso) => formatDayAwareTimestamp(iso, timestampFormat)),
    [cardAt, timestampFormat],
  );
}
