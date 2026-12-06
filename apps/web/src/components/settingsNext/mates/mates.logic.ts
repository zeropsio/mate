import type { MenuGroup, MenuMate } from "@t3tools/client-runtime/data";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { MateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import type { HqMateEntry } from "@t3tools/shared/hqStream";

import { MATE_STOP_WORDS, type MateRowSecond } from "~/components/zerops/SidebarMateRow.logic";
import type { ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
import type { AddMateDoor } from "~/zerops/addMateDoor";

/** A section keeps its application's HQ rows in HQ order, including open births. */
export function projectMates(
  groups: ReadonlyArray<MenuGroup>,
  groupId: string,
): ReadonlyArray<MenuMate> | undefined {
  return groups
    .find((group) => group.id === groupId)
    ?.members.filter((member) => member.kind === "mate");
}

/** An open birth uses its plan until HQ places the Mate. */
export function isAutomatedMate(member: MenuMate): boolean {
  return (member.placement?.mate?.automated ?? member.intent?.automated) === true;
}

export function mateTabOffers(
  addDoor: AddMateDoor["kind"],
  managesOrganization: boolean,
  hasAutomated = false,
) {
  const addMate = addDoor === "offered";
  return {
    addMate,
    addAutomatedMate: managesOrganization && addMate,
    automationLink: managesOrganization,
    showAutomated: hasAutomated || managesOrganization,
  };
}

interface OfferedAction {
  readonly id: string;
  readonly disabled?: boolean;
}

/** Place actions admitted by the Mate's role and lifecycle in their one spot on the page. */
export function matePageOffers<Action extends OfferedAction>(
  entries: ReadonlyArray<Action | ZeropsMenuSeparator>,
) {
  const offered = entries.filter(
    (entry): entry is Action => !("separator" in entry) && !entry.disabled,
  );
  const action = (id: string) => offered.find((entry) => entry.id === id);
  return {
    restart: action("restart"),
    start: action("start"),
    rename: action("rename-agent"),
    face: action("face"),
    access: action("access"),
    handOver: action("assign"),
    move: action("move"),
    delete: action("delete"),
    recovery: offered.filter(
      (entry) => entry.id.startsWith("continue-") || entry.id.startsWith("end-"),
    ),
  };
}

export type MateChip = {
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  readonly press?: "try" | "sign-in";
  readonly detail?: string;
  readonly stoppedReason?: string;
};

export function matePageReach(
  entry: HqMateEntry | undefined,
  going: boolean,
  press: MateChip["press"],
) {
  const reach = mateConversationOffers(entry);
  const openConversation = reach.read && !going;
  const writable = reach.write && !going;
  return {
    openConversation,
    writable,
    readOnly: reach.read && !reach.write,
    live: reach.live && !going,
    tryWork: openConversation && press === "try",
    signIn: writable && press === "sign-in",
  };
}

const OPERATION_LABELS: Partial<Record<MateRowSecond["kind"], string>> = {
  deleting: "Deleting…",
  "deletion-failed": "Delete failed",
  moving: "Moving…",
  moved: "Moved",
  "move-failed": "Move failed",
  restarting: "Restarting…",
  "restart-failed": "Restart failed",
  "mate-changing": "Updating settings…",
  "mate-change-failed": "Settings change failed",
  "handing-over": "Handing over…",
  "handover-failed": "Hand over failed",
};

export function mateStateChip({
  operation,
  stop,
  running,
  signIn,
  readyToTry,
  working,
  needsInput,
  failed,
}: {
  readonly operation: MateRowSecond | undefined;
  readonly stop: MateStopStanding | undefined;
  readonly running: boolean;
  readonly signIn: MateSignInStanding;
  readonly readyToTry: boolean;
  readonly working: boolean;
  readonly needsInput: boolean;
  readonly failed: boolean;
}): MateChip {
  if (operation?.kind === "move-stopped") {
    return { label: "Move stopped", tone: "warning", stoppedReason: operation.text };
  }
  if (operation !== undefined && "text" in operation) {
    const label = OPERATION_LABELS[operation.kind];
    if (label !== undefined) {
      return {
        label,
        tone: operation.kind.endsWith("-failed") ? "danger" : "info",
        ...(operation.text !== label && { detail: operation.text }),
      };
    }
  }
  if (stop !== undefined) return { label: MATE_STOP_WORDS[stop], tone: "neutral" };
  if (signIn.kind === "signing-in") return { label: "Signing in", tone: "info" };
  if (signIn.kind === "needs-sign-in") {
    return { label: "Sign in", tone: "warning", ...(signIn.canSignIn && { press: "sign-in" }) };
  }
  if (needsInput) return { label: "Needs you", tone: "warning" };
  if (readyToTry) return { label: "Ready to try", tone: "warning", press: "try" };
  if (failed) return { label: "Work stopped", tone: "danger" };
  if (working) return { label: statusLabel("working"), tone: "info" };
  return running ? { label: "Running", tone: "success" } : { label: "Reading", tone: "neutral" };
}
