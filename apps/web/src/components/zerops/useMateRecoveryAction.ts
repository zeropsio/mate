import { createElement } from "react";
import { useHeldZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { readerReach } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useRecoveryCommand, useRecoveryFeedback } from "~/zerops/recoveryOutcomes";
import { RecoveryItems } from "./RecoveryOutcomes";
import { mateProjectChangeOf } from "@t3tools/client-runtime/data";
import { mateProjectChangeLine } from "./SidebarMateRow.logic";
import { Text } from "~/components/ui/text";
import { Button } from "~/components/ui/button";

const NO_REACH = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: { read: false, work: false, administer: false, operate: false },
  conversation: { read: false, write: false, live: false },
});

/**
 * A Mate's held row and whether the viewer works on it (`mateReach`'s work door, HQ's word): its
 * recovery verbs and its Enable are offered only where they do.
 */
export function useMateWriteAccess(projectId: string | null) {
  const rows = useHeldZeropsDetailCandidates();
  const candidate = rows.find((row) => row.project.id === projectId);
  const orgId = useAccountOrgId();
  const reach = useProjection(
    readerReach,
    orgId === null || projectId === null ? null : { orgId, projectId },
    NO_REACH,
  );
  const writes = reach.said && reach.doors.work;
  // `said`: HQ has answered what this person may do here, so a missing door is a no, not a wait.
  return { rows, candidate, writes, said: reach.said };
}

/** The same admitted platform operations used by the menu, from the disconnected Mate's notice. */
export function useMateRecoveryAction(projectId: string | null) {
  const { candidate, writes } = useMateWriteAccess(projectId);
  const command = useRecoveryCommand("recovery");
  const { items } = useRecoveryFeedback(projectId);
  const mateOperation = mateProjectChangeOf(candidate?.project.hq?.operation);
  const pressing = items.some(({ outcome }) => outcome.busy);
  const standing = mateOperation?.standing;
  const line =
    pressing || mateOperation?.kind === "mate_rename"
      ? undefined
      : mateProjectChangeLine(mateOperation);
  const busy = mateOperation?.open === true || pressing;
  const act =
    candidate?.service === undefined || !writes || mateOperation?.open === true
      ? undefined
      : async (action: "start" | "restart") => {
          if (candidate.service === undefined) return;
          await command(
            {
              key: candidate.key,
              projectId: candidate.project.id,
              serviceId: candidate.service.id,
              status: candidate.service.status,
              name: candidate.project.name,
            },
            action,
          );
        };
  return {
    act,
    busy,
    feedback:
      line !== undefined
        ? createElement(
            "div",
            { className: "flex flex-wrap items-center gap-2" },
            createElement(Text, {
              variant: line.kind === "mate-change-failed" ? "error" : "remark",
              children: line.text,
            }),
            act !== undefined && mateOperation?.kind === "mate_start" && standing?.kind === "failed"
              ? createElement(
                  Button,
                  { size: "sm", variant: "ghost", onClick: () => void act("start") },
                  "Try again",
                )
              : null,
          )
        : items.length === 0
          ? null
          : createElement(RecoveryItems, { items, onRetry: act }),
  };
}
