/** What the account's one line says and does, Try now's own run included (`accountFootLine`). */
import { useCallback, useEffect, useMemo, useState } from "react";

import { useAccountTrouble } from "./inventoryContext";
import { TRY_NOW_SETTLE_MS, accountFootLine, type TryNowAttempt } from "./inventoryTrouble.logic";

interface AccountVoice {
  readonly sentence: string;
  /** What isn't answering, named under the sentence. */
  readonly title: string;
  readonly action: {
    readonly label: "Try now" | "Trying…";
    readonly run: () => void;
    /** Running: shown, not pressable again. */
    readonly busy: boolean;
  };
}

/**
 * The account's line from its trouble (`useAccountTrouble`). Try now is never a silent no-op: it
 * says "Trying…" while it runs, and after `TRY_NOW_SETTLE_MS` says where that did not help.
 */
export function useAccountVoice(): AccountVoice | null {
  const facts = useAccountTrouble();
  const [attempt, setAttempt] = useState<TryNowAttempt>("idle");
  const [tried, setTried] = useState(0);
  const retry = facts?.retry;
  const tryNow = useCallback(() => {
    retry?.();
    setAttempt("trying");
    setTried((count) => count + 1);
  }, [retry]);
  const unanswered = facts?.unanswered ?? false;
  useEffect(() => {
    if (tried === 0) return;
    const timer = setTimeout(() => setAttempt("still"), TRY_NOW_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [tried]);
  // A trouble that ended takes its attempt with it: the next one starts untried.
  if (!unanswered && attempt !== "idle") setAttempt("idle");
  const line = accountFootLine({ unanswered, attempt });
  const sentence = line?.sentence;
  const busy = line?.action === "trying";
  const title = facts?.subject;
  return useMemo(
    () =>
      sentence === undefined || title === undefined
        ? null
        : {
            sentence,
            title,
            action: { label: busy ? "Trying…" : "Try now", run: tryNow, busy },
          },
    [busy, sentence, title, tryNow],
  );
}
