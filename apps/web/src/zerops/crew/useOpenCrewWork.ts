/**
 * Opens the work a row names (`MateBarOpen`, a crew's task by `crewRunOpen`) as its sheet over
 * the page: a Draft's review, a Board task's sheet, a crew's own task's card expanded. Every press
 * on a crew's task goes through it: its row in the Mate's and the crews' cards, its task in the
 * Crew tab.
 */
import type { MateBarOpen } from "@t3tools/client-runtime/zerops/mateBar";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback } from "react";

import { useOpenReview } from "../review";

export type CrewWorkOpen = Exclude<MateBarOpen, { readonly kind: "piece" }>;

export function useOpenCrewWork(
  environmentId: EnvironmentId,
  /** The Mate's application, whose Drafts and Board the work is in; `null` while it is unread. */
  groupId: string | null,
): (open: CrewWorkOpen) => void {
  const openReview = useOpenReview();
  return useCallback(
    (open: CrewWorkOpen) => {
      switch (open.kind) {
        case "change":
          if (groupId !== null) openReview({ kind: "change", groupId, number: open.number });
          return;
        case "task":
          if (groupId !== null) openReview({ kind: "task", groupId, taskId: open.taskId });
          return;
        case "crew-run":
          openReview({ kind: "crew-run", environmentId, crewId: open.crewId });
          return;
      }
    },
    [environmentId, groupId, openReview],
  );
}
