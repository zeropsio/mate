/**
 * The conversation's watch over its open board asks, drawn or not: a card may stand far above the
 * end, in turns the conversation has not read. The newest one still open docks above the composer
 * (`boardAskToDock`), where an ask that waits on the person stands while its card is out of view;
 * the one docked before it goes. Draws nothing itself.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { useThreadDetail } from "~/state/entities";
import { dockAsk, undockAsk } from "../../ask/askReveal";
import { boardAskToDock } from "./boardAsk.logic";
import { BoardAskCardContainer } from "./BoardAskCardContainer";

const selectDocked = (detail: { readonly activities?: unknown } | null): string | null =>
  boardAskToDock(detail?.activities as Parameters<typeof boardAskToDock>[0]);

export function BoardAskWatch({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const requestId = useThreadDetail(threadRef, selectDocked);
  const threadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  useEffect(() => {
    if (threadRef === null || threadKey === null || requestId === null) return;
    dockAsk(threadKey, {
      askId: requestId,
      render: () => (
        <BoardAskCardContainer
          density="compact"
          environmentId={threadRef.environmentId}
          key={requestId}
          requestId={requestId}
          threadRef={threadRef}
        />
      ),
    });
    return () => undockAsk(threadKey, requestId);
  }, [requestId, threadKey, threadRef]);
  return null;
}
