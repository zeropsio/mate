/**
 * A Draft's one act (Accept, Accept and merge, Merge) pressed from a list: what HQ's record of it
 * offers, sent through HQ as its card and its sheet send it (`useChangeReviewPress`). Its review is
 * read while the list shows it.
 */
import { changeReviewActions } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { MateBarAct } from "@t3tools/client-runtime/zerops/mateBar";
import { changePressSaid } from "@t3tools/client-runtime/zerops/work/changePress";
import { useMemo } from "react";

import { useChangeReviewPress } from "./changeActs";
import { useChangeReviewRead } from "./useChangeSheet";
import { useWorkChange } from "./useAppWork";

export interface DraftPress {
  readonly pending: boolean;
  /** Why it cannot be sent now. */
  readonly held: string | undefined;
  /** What HQ said of the last press. */
  readonly said: string | undefined;
  readonly press: () => void;
}

export function useDraftPress(appId: string, number: number, act: MateBarAct): DraftPress {
  const link = useMemo(() => ({ appId, number }), [appId, number]);
  const review = useChangeReviewRead(link);
  const work = useWorkChange(appId, link);
  const operation = useChangeReviewPress(review.read);
  const detail = review.read.kind === "read" ? review.read.detail.change : undefined;
  const action = useMemo(() => {
    if (detail === undefined) return undefined;
    const current = work === undefined ? detail : { ...detail, work };
    const offered = changeReviewActions(current, changeReviewLook(current, undefined)).find(
      (candidate) => candidate.press === act,
    );
    return offered !== undefined && "write" in offered ? offered : undefined;
  }, [act, detail, work]);
  const state = operation.stateOf(action !== undefined);
  return {
    pending: state.kind === "on-its-way",
    held: state.kind === "held" ? state.why : undefined,
    said: operation.outcome === undefined ? undefined : changePressSaid(operation.outcome).line,
    press: () => {
      if (action !== undefined) void operation.press(action);
    },
  };
}
