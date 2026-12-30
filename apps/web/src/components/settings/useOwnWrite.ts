import { useState } from "react";

/** A record's latest write as its reading tells it; `words` say why one was refused or lost. */
interface LatestWrite {
  readonly kind: string;
  readonly words?: string;
}

/**
 * A form's own write on a record it may share with other forms: sent from it until HQ answers that
 * write, then the answer once (`settled`, its refusal's words or none). Never another form's write,
 * nor the answer to an earlier one still shown when this one is sent.
 */
export function useOwnWrite(action: LatestWrite) {
  // The action shown as this form's write was sent; `null` while it has none under way.
  const [from, setFrom] = useState<{
    readonly action: LatestWrite;
    readonly accepted: (() => void) | undefined;
  } | null>(null);
  const answered =
    from !== null &&
    action !== from.action &&
    (action.kind === "done" || action.kind === "failed" || action.kind === "unresolved");
  if (answered) {
    setFrom(null);
    if (action.kind === "done") from.accepted?.();
  }
  return {
    sent: from !== null && !answered,
    settled: answered ? { refusal: action.kind === "done" ? null : (action.words ?? null) } : null,
    /** `accepted` clears what was typed: a write refused or never answered leaves it in its fields. */
    send: (accepted?: () => void) => {
      setFrom({ action, accepted });
    },
  };
}

/** Empties a field an accepted write took, unless the person has typed something else in it since. */
export const emptied = (sent: string) => (now: string) => (now === sent ? "" : now);
