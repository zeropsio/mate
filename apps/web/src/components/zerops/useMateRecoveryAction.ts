import { createElement } from "react";
import { useHeldZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { readerReach } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useRecoveryCommand, useRecoveryFeedback } from "~/zerops/recoveryOutcomes";
import type { MatePresses } from "~/zerops/mateRecovery.logic";
import { ContainerPress } from "./ContainerPress";
import { RecoveryItems } from "./RecoveryOutcomes";
import { mateProjectChangeOf } from "@t3tools/client-runtime/data";
import { matePress } from "@t3tools/client-runtime/data/mateState";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { useMateStates } from "./mateActions/useMateStates";
import { mateProjectChangeLine } from "./SidebarMateRow.logic";
import { Text } from "~/components/ui/text";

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

/**
 * The same admitted platform operations used by the menu, from the disconnected Mate's notice:
 * `presses` holds the verbs its state offers (`mateState`), and is absent for a person who may
 * not work on it or while HQ carries one out.
 */
export function useMateRecoveryAction(projectId: string | null) {
  const { candidate, writes } = useMateWriteAccess(projectId);
  const stateOf = useMateStates(useZeropsContainers().levels);
  const command = useRecoveryCommand("recovery");
  const { items } = useRecoveryFeedback(projectId);
  const nowMs = useNowMs();
  const mateOperation = mateProjectChangeOf(candidate?.project.hq?.operation);
  const pressing = items.some(({ outcome }) => outcome.busy);
  const standing = mateOperation?.standing;
  const line =
    pressing || mateOperation?.kind === "mate_rename"
      ? undefined
      : mateProjectChangeLine(mateOperation, nowMs);
  const busy = pressing;
  const pressesOf = (): MatePresses | undefined => {
    const service = candidate?.service;
    if (candidate === undefined || service === undefined) return undefined;
    if (!writes || pressing) return undefined;
    const { verbs, held } = stateOf(candidate);
    const act = verbs.start ? "start" : verbs.restart ? "restart" : undefined;
    if (act === undefined) return {};
    const answer = matePress(candidate, held, act === "start" ? "mate_start" : "mate_restart");
    if (answer.kind === "absent") return {};
    const press = (action: "start" | "restart") => () =>
      void command(
        {
          key: candidate.key,
          projectId: candidate.project.id,
          serviceId: service.id,
          name: candidate.project.name,
        },
        action,
      );
    return {
      [act]: press(act),
      ...(answer.kind === "held" ? { held: answer.why } : {}),
    };
  };
  const presses = pressesOf();
  return {
    presses,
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
            presses?.start !== undefined &&
              mateOperation?.kind === "mate_start" &&
              standing?.kind === "failed"
              ? createElement(ContainerPress, {
                  label: "Try again",
                  held: presses.held,
                  onPress: presses.start,
                  variant: "ghost",
                })
              : null,
          )
        : items.length === 0
          ? null
          : createElement(RecoveryItems, { items, presses }),
  };
}
