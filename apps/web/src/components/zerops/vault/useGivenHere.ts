/**
 * What became of a value given on this card once something else closed it: the recipe gives it now,
 * a colleague set it, the Mate asks no more. The card says it in place of its field (`words`); where
 * a list already draws the next ask instead, a notice does, once a write under way has ended.
 * Holds whether something was typed and how its write ended, never the value.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { noticeDoor } from "~/lib/notices";
import {
  givenHereNotice,
  givenHereWords,
  type GivenAsk,
  type VaultAskWritten,
} from "./givenHere.logic";

export function useGivenHere(
  { requestId, record, ask }: Pick<GivenAsk, "ask" | "record"> & { readonly requestId: string },
  recordNow: ((requestId: string) => GivenAsk["record"] | null) | undefined,
  tell: (notice: NonNullable<ReturnType<typeof givenHereNotice>>) => unknown = noticeDoor.add,
) {
  const [written, setWritten] = useState<VaultAskWritten>(null);
  const now = useRef({
    away: false,
    pressed: null as string | null,
    typed: false,
    written: null as VaultAskWritten,
  });
  const sayAway = useCallback(() => {
    const { away, pressed, typed, written: ended } = now.current;
    const closed = away ? recordNow?.(requestId) : null;
    if (closed == null) return;
    const pending = pressed === null ? null : { pressed };
    const notice = givenHereNotice({ ask, record: closed, pending }, ended, typed);
    if (notice !== null) tell(notice);
  }, [ask, recordNow, requestId, tell]);
  useEffect(() => {
    const held = now.current;
    held.away = false;
    return () => {
      held.away = true;
      sayAway();
    };
  }, [sayAway]);
  return {
    /** What the card says, by its press under way and whether its field holds something. */
    words: (pending: GivenAsk["pending"]) => (typed: boolean) =>
      givenHereWords({ record, pending }, written, typed),
    typed: useCallback((typed: boolean) => {
      now.current.typed = typed;
    }, []),
    wrote: useCallback((how: VaultAskWritten) => {
      now.current.written = how;
      setWritten(how);
    }, []),
    began: useCallback((pressed: string) => {
      now.current.pressed = pressed;
    }, []),
    ended: useCallback(
      (took: boolean) => {
        // The person's own answer is their word on whatever the field held.
        if (took) now.current.typed = false;
        now.current.pressed = null;
        sayAway();
      },
      [sayAway],
    ),
  };
}
