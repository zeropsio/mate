/**
 * What a crewmate's chat says (PRD §4.5, §5.6): on an earlier conversation,
 * in the composer's place, where the crewmate talks now — nothing is sent
 * from here, since a send would go there; on the current one, that its
 * job or the crew's goal changed, with no version. Probe 22 failed, so a
 * resumed session keeps the prompt it began with: its next message starts a
 * fresh conversation (BUILD §1). That is said only where the person wrote: a
 * conversation only the crew ran holds nothing of theirs a fresh one leaves
 * behind.
 *
 * Pure: no clock, no I/O.
 */
import {
  crewEarlierStintNotice,
  crewPendingNotice,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewmateView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { ThreadId } from "@t3tools/contracts";

export interface CrewChatNotices {
  readonly retired: {
    readonly text: string;
    readonly currentThreadId: ThreadId | null;
  } | null;
  readonly pending: string | null;
}

export function crewChatNotices(
  row: Pick<CrewmateView, "crewmate" | "pending">,
  threadId: ThreadId,
  /** The person has a message of their own in this conversation. */
  personWrote: boolean,
): CrewChatNotices {
  const { crewmate, pending } = row;
  if (threadId !== crewmate.currentThreadId) {
    return {
      retired: {
        text: crewEarlierStintNotice(crewmate.displayName),
        currentThreadId: crewmate.currentThreadId,
      },
      pending: null,
    };
  }
  return {
    retired: null,
    pending: pending === null || !personWrote ? null : crewPendingNotice(pending),
  };
}
