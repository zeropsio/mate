/**
 * Accept all N… on a phase heading (`allOnYou`, docs/architecture/project-board.md §3.7): the
 * reader confirms the Drafts it names, then each is accepted by its own HQ write, pinned to the
 * revision and the Accept HQ offered (`HeadingAccept`), as its card's Accept would send it. HQ
 * refuses a Draft that moved on since; the others stand accepted.
 */
import type { HeadingAccept } from "@t3tools/client-runtime/data/projections/work";
import { changeReviewReceipt } from "@t3tools/client-runtime/zerops";
import { useCallback, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountDataOptional } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";

/** Where Accept all stands: closed, asking the reader, sending, or HQ refused some Drafts. */
export type AcceptAllState =
  | { readonly kind: "idle" }
  | { readonly kind: "confirming"; readonly accepts: ReadonlyArray<HeadingAccept> }
  | { readonly kind: "accepting"; readonly accepts: ReadonlyArray<HeadingAccept> }
  | {
      readonly kind: "refused";
      readonly accepts: ReadonlyArray<HeadingAccept>;
      /** Each refused Draft by its number, in HQ's words. */
      readonly refusals: ReadonlyArray<string>;
    };

const IDLE: AcceptAllState = { kind: "idle" };

export function useAcceptAll(): {
  readonly state: AcceptAllState;
  readonly onPress: (accepts: ReadonlyArray<HeadingAccept>) => void;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
} {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const [state, setState] = useState<AcceptAllState>(IDLE);
  const onPress = useCallback((accepts: ReadonlyArray<HeadingAccept>) => {
    setState({ kind: "confirming", accepts });
  }, []);
  const onClose = useCallback(() => {
    setState((now) => (now.kind === "accepting" ? now : IDLE));
  }, []);
  const onConfirm = useCallback(() => {
    if (state.kind !== "confirming" || operations === null || orgId == null) return;
    const { accepts } = state;
    setState({ kind: "accepting", accepts });
    void Promise.all(
      accepts.map(async (accept): Promise<string | null> => {
        const { link, expectedHead, expectedText, wish } = accept;
        try {
          const { progress } = await operations.submit(
            { kind: "accept-revision", orgId, link, expectedHead, expectedText, wish },
            randomUUID(),
          );
          const receipt = changeReviewReceipt(progress);
          if (receipt.kind === "moved")
            return `${accept.number}: its Draft changed since. Open it to read the new one.`;
          return receipt.kind === "refused" ? `${accept.number}: ${receipt.reason}` : null;
        } catch {
          return `${accept.number}: HQ did not confirm the request.`;
        }
      }),
    ).then((said) => {
      const refusals = said.filter((words): words is string => words !== null);
      setState(refusals.length === 0 ? IDLE : { kind: "refused", accepts, refusals });
    });
  }, [operations, orgId, state]);
  return { state, onPress, onConfirm, onClose };
}
